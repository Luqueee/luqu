package gin

import (
	"go/ast"
	"go/constant"
	"go/types"
	"reflect"
	"slices"
	"sort"

	"tinfra.internal/discovery-go/internal/gosource"
)

func (r *reader) respond(call *ast.CallExpr) {
	value := r.TypesInfo.Types[call.Args[0]].Value
	if value == nil || value.Kind() != constant.Int {
		r.Fail(call.Args[0], "RESPONSE", "status must be a constant integer")
	}
	status, ok := constant.Int64Val(value)
	if !ok || status < 100 || status > 599 {
		r.Fail(call.Args[0], "RESPONSE", "invalid HTTP status")
	}
	r.ev.responses = append(r.ev.responses, gosource.Response{Status: int(status), At: r.Loc(call), Schema: r.value(call.Args[1])})
}

// value describes what an expression serializes to: constants, map literals and statically typed values.
func (a *analyzer) value(e ast.Expr) any {
	tv := a.TypesInfo.Types[e]
	if tv.IsNil() {
		return map[string]any{"type": "null"}
	}
	if lit, ok := ast.Unparen(e).(*ast.CompositeLit); ok {
		if _, isMap := tv.Type.Underlying().(*types.Map); isMap {
			return a.mapLiteral(lit)
		}
	}
	schema := a.TypedSchema(e, tv.Type, false, map[types.Type]bool{})
	if tv.Value == nil {
		return schema
	}
	return a.constant(e, schema.(map[string]any), tv.Value)
}

func (a *analyzer) constant(e ast.Expr, schema map[string]any, value constant.Value) any {
	out := map[string]any{"type": schema["type"]}
	switch value.Kind() {
	case constant.String:
		out["const"] = constant.StringVal(value)
	case constant.Bool:
		out["const"] = constant.BoolVal(value)
	case constant.Int:
		n, ok := constant.Int64Val(value)
		if !ok {
			a.Fail(e, "RESPONSE", "integer constant out of range")
		}
		out["const"] = n
	case constant.Float:
		out["const"], _ = constant.Float64Val(value)
	default:
		a.Fail(e, "RESPONSE", "unsupported constant")
	}
	return out
}

// mapLiteral describes a map literal with constant string keys; every key is always present.
func (a *analyzer) mapLiteral(lit *ast.CompositeLit) any {
	props := map[string]any{}
	required := []string{}
	for _, element := range lit.Elts {
		kv, ok := element.(*ast.KeyValueExpr)
		if !ok {
			a.Fail(element, "RESPONSE", "expected keyed map entry")
		}
		key, ok := a.constString(kv.Key)
		if !ok {
			a.Fail(element, "RESPONSE", "response key must be a constant string")
		}
		if _, exists := props[key]; exists {
			a.Fail(element, "RESPONSE", "duplicate response key")
		}
		props[key] = a.value(kv.Value)
		required = append(required, key)
	}
	sort.Strings(required)
	out := map[string]any{"type": "object", "properties": props}
	if len(required) > 0 {
		out["required"] = required
	}
	return out
}

// mergeResponses joins repeated statuses into one anyOf, keeping the first location of each.
func mergeResponses(all []gosource.Response) []gosource.Response {
	var out []gosource.Response
	for _, response := range all {
		i := slices.IndexFunc(out, func(r gosource.Response) bool { return r.Status == response.Status })
		if i < 0 {
			out = append(out, response)
			continue
		}
		out[i].Schema = union(out[i].Schema, response.Schema)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Status < out[j].Status })
	return out
}

func alternatives(schema any) []any {
	if m, ok := schema.(map[string]any); ok && len(m) == 1 {
		if list, ok := m["anyOf"].([]any); ok {
			return list
		}
	}
	return []any{schema}
}

func union(a, b any) any {
	list := alternatives(a)
	for _, candidate := range alternatives(b) {
		if !slices.ContainsFunc(list, func(existing any) bool { return reflect.DeepEqual(existing, candidate) }) {
			list = append(slices.Clone(list), candidate)
		}
	}
	if len(list) == 1 {
		return list[0]
	}
	return map[string]any{"anyOf": list}
}
