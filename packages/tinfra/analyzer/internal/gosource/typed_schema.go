package gosource

import (
	"go/ast"
	"go/types"
	"reflect"
	"sort"
	"strings"
)

// FieldRefiner adjusts the schema of a struct field from its tag and reports whether the field is required.
type FieldRefiner func(n ast.Node, tag reflect.StructTag, typ types.Type, schema any) (any, bool)

// IsRawJSON identifies the standard raw JSON type, including aliases.
func IsRawJSON(t types.Type) bool {
	named, ok := types.Unalias(t).(*types.Named)
	if !ok || named.Obj().Pkg() == nil {
		return false
	}
	p, name := named.Obj().Pkg().Path(), named.Obj().Name()
	return p == "encoding/json" && name == "RawMessage" || p == "encoding/json/jsontext" && name == "Value"
}

// TypedSchema describes supported JSON types and rejects custom encoding.
func (a *Package) TypedSchema(n ast.Node, t types.Type, input bool, seen map[types.Type]bool) any {
	return a.TypedSchemaFields(n, t, input, seen, nil)
}

// TypedSchemaFields is TypedSchema with a refiner applied to struct fields.
// With a refiner, the refiner alone decides which fields are required.
// Slice elements are never refined: validators do not dive into them by default.
func (a *Package) TypedSchemaFields(n ast.Node, t types.Type, input bool, seen map[types.Type]bool, refine FieldRefiner) any {
	if IsRawJSON(t) {
		a.Fail(n, "BODY", "raw JSON field needs a proven scalar decoder")
	}
	if named, ok := t.(*types.Named); ok && named.Obj().Pkg() != nil {
		p, name := named.Obj().Pkg().Path(), named.Obj().Name()
		if p == "time" && name == "Time" {
			return map[string]any{"type": "string"}
		}
		if !input {
			for _, name := range []string{"MarshalJSON", "MarshalText"} {
				if method, _, _ := types.LookupFieldOrMethod(t, true, nil, name); method != nil {
					a.Fail(n, "SCHEMA", "custom JSON encoding is unsupported")
				}
			}
		}
	}
	if seen[t] {
		a.Fail(n, "SCHEMA", "recursive JSON types are unsupported")
	}
	switch v := t.Underlying().(type) {
	case *types.Basic:
		switch {
		case v.Info()&types.IsString != 0:
			return map[string]any{"type": "string"}
		case v.Info()&types.IsBoolean != 0:
			return map[string]any{"type": "boolean"}
		case v.Info()&types.IsInteger != 0:
			return map[string]any{"type": "integer"}
		case v.Info()&types.IsFloat != 0:
			return map[string]any{"type": "number"}
		}
	case *types.Slice:
		if b, ok := v.Elem().Underlying().(*types.Basic); ok && b.Kind() == types.Uint8 {
			a.Fail(n, "SCHEMA", "byte slices use base64 JSON encoding")
		}
		seen[t] = true
		item := a.TypedSchemaFields(n, v.Elem(), input, seen, nil)
		delete(seen, t)
		return map[string]any{"anyOf": []any{map[string]any{"type": "array", "items": item}, map[string]any{"type": "null"}}}
	case *types.Pointer:
		seen[t] = true
		item := a.TypedSchemaFields(n, v.Elem(), input, seen, refine)
		delete(seen, t)
		return map[string]any{"anyOf": []any{item, map[string]any{"type": "null"}}}
	case *types.Struct:
		a.RejectCustomDecoder(n, t)
		seen[t] = true
		defer delete(seen, t)
		props := map[string]any{}
		required := []string{}
		for i := range v.NumFields() {
			f := v.Field(i)
			if !f.Exported() {
				continue
			}
			if f.Embedded() {
				a.Fail(n, "SCHEMA", "embedded JSON fields are unsupported")
			}
			tag := reflect.StructTag(v.Tag(i))
			parts := strings.Split(tag.Get("json"), ",")
			if parts[0] == "-" {
				continue
			}
			name := parts[0]
			if name == "" {
				name = f.Name()
			}
			omit := false
			for _, opt := range parts[1:] {
				if opt == "omitempty" {
					omit = true
				} else if opt != "" {
					a.Fail(n, "SCHEMA", "unsupported JSON tag option")
				}
			}
			if _, exists := props[name]; exists {
				a.Fail(n, "SCHEMA", "ambiguous JSON field name")
			}
			schema := a.TypedSchemaFields(n, f.Type(), input, seen, refine)
			needed := !input && !omit
			if refine != nil {
				schema, needed = refine(n, tag, f.Type(), schema)
			}
			props[name] = schema
			if needed {
				required = append(required, name)
			}
		}
		sort.Strings(required)
		out := map[string]any{"type": "object", "properties": props}
		if len(required) > 0 {
			out["required"] = required
		}
		return out
	}
	a.Fail(n, "SCHEMA", "unsupported JSON type: "+t.String())
	return nil
}

// RejectCustomDecoder rejects custom JSON decoding methods.
func (a *Package) RejectCustomDecoder(n ast.Node, typ types.Type) {
	for _, name := range []string{"UnmarshalJSON", "UnmarshalText"} {
		if obj, _, _ := types.LookupFieldOrMethod(typ, true, nil, name); obj != nil {
			a.Fail(n, "BODY", "custom JSON decoding is unsupported")
		}
		if obj, _, _ := types.LookupFieldOrMethod(types.NewPointer(typ), true, nil, name); obj != nil {
			a.Fail(n, "BODY", "custom JSON decoding is unsupported")
		}
	}
}
