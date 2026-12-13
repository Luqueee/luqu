package gin

import (
	"go/ast"
	"go/types"
	"maps"
	"reflect"
	"strconv"
	"strings"
)

// binding translates validator `binding` tags into JSON Schema constraints.
type binding struct {
	*analyzer
	required bool // some bound field must be present, so a null body is rejected
}

type tagRules struct {
	required         bool
	min, max, length *string
	oneof            []string
}

// bodySchema describes the JSON a bind call accepts.
func (r *reader) bodySchema(n ast.Node, t types.Type) any {
	b := &binding{analyzer: r.analyzer}
	schema := r.TypedSchemaFields(n, t, true, map[types.Type]bool{}, b.refine)
	if b.required {
		return schema
	}
	return map[string]any{"anyOf": []any{schema, map[string]any{"type": "null"}}}
}

func (b *binding) refine(n ast.Node, tag reflect.StructTag, typ types.Type, schema any) (any, bool) {
	raw := tag.Get("binding")
	if raw == "" || raw == "-" {
		return schema, b.implied(typ, schema)
	}
	rules := b.parse(n, raw)
	if rules.required {
		b.required = true
	} else if rules.min != nil || rules.length != nil || rules.oneof != nil {
		b.Fail(n, "BINDING", "min, len and oneof need required: an absent field is its zero value")
	}
	switch u := typ.Underlying().(type) {
	case *types.Pointer, *types.Slice:
		if rules.min != nil || rules.max != nil || rules.length != nil || rules.oneof != nil {
			b.Fail(n, "BINDING", "only required is supported on pointer and slice fields")
		}
		return nonNull(schema), rules.required
	case *types.Basic:
		return b.basic(n, rules, u.Info(), schema.(map[string]any)), rules.required
	}
	b.Fail(n, "BINDING", "binding tags are unsupported on this field type")
	return nil, false
}

// implied reports a struct field whose zero value fails validation because it has required fields.
func (b *binding) implied(typ types.Type, schema any) bool {
	m, ok := schema.(map[string]any)
	if _, isStruct := typ.Underlying().(*types.Struct); !ok || !isStruct || m["required"] == nil {
		return false
	}
	b.required = true
	return true
}

func (b *binding) parse(n ast.Node, raw string) tagRules {
	var rules tagRules
	for _, token := range strings.Split(raw, ",") {
		name, value, hasValue := strings.Cut(token, "=")
		switch {
		case name == "required" && !hasValue:
			rules.required = true
		case name == "min" && hasValue:
			rules.min = &value
		case name == "max" && hasValue:
			rules.max = &value
		case name == "len" && hasValue:
			rules.length = &value
		case name == "oneof" && hasValue && !strings.Contains(value, "'"):
			rules.oneof = strings.Fields(value)
		case name == "email" && !hasValue:
			b.Fail(n, "BINDING", "email has no JSON Schema representation supported by the generated clients")
		default:
			b.Fail(n, "BINDING", "unsupported binding tag "+token)
		}
	}
	return rules
}

// nonNull drops the null alternative of a required pointer or slice.
func nonNull(schema any) any {
	if list, ok := schema.(map[string]any)["anyOf"].([]any); ok && len(list) == 2 {
		return list[0]
	}
	return schema
}

func (b *binding) basic(n ast.Node, rules tagRules, kind types.BasicInfo, schema map[string]any) any {
	out := maps.Clone(schema)
	switch {
	case kind&types.IsString != 0:
		b.text(n, rules, out)
	case kind&(types.IsInteger|types.IsFloat) != 0:
		b.number(n, rules, kind&types.IsInteger != 0, out)
	case kind&types.IsBoolean != 0 && rules.required && rules.max == nil:
		out["const"] = true
	default:
		b.Fail(n, "BINDING", "unsupported binding tag for this field type")
	}
	return out
}

func (b *binding) count(n ast.Node, value string) int {
	count, err := strconv.Atoi(value)
	if err != nil || count < 0 {
		b.Fail(n, "BINDING", "length constraints need a non-negative integer")
	}
	return count
}

func (b *binding) text(n ast.Node, rules tagRules, out map[string]any) {
	minimum := 0
	if rules.required {
		minimum = 1
	}
	if rules.min != nil {
		minimum = max(minimum, b.count(n, *rules.min))
	}
	if rules.length != nil {
		minimum = b.count(n, *rules.length)
		out["maxLength"] = minimum
	}
	if minimum > 0 || rules.length != nil {
		out["minLength"] = minimum
	}
	if rules.max != nil {
		out["maxLength"] = b.count(n, *rules.max)
	}
	if rules.oneof != nil {
		values := make([]any, len(rules.oneof))
		for i, value := range rules.oneof {
			values[i] = value
		}
		out["enum"] = values
	}
}

func (b *binding) number(n ast.Node, rules tagRules, integer bool, out map[string]any) {
	parse := func(value string) any {
		if integer {
			number, err := strconv.ParseInt(value, 10, 64)
			if err != nil {
				b.Fail(n, "BINDING", "numeric constraints need an integer")
			}
			return number
		}
		number, err := strconv.ParseFloat(value, 64)
		if err != nil {
			b.Fail(n, "BINDING", "numeric constraints need a number")
		}
		return number
	}
	excludesZero := rules.length != nil || rules.oneof != nil
	if rules.min != nil {
		out["minimum"] = parse(*rules.min)
		if floor, _ := strconv.ParseFloat(*rules.min, 64); floor > 0 {
			excludesZero = true
		}
	}
	if rules.max != nil {
		out["maximum"] = parse(*rules.max)
	}
	if rules.length != nil {
		out["const"] = parse(*rules.length)
	}
	if rules.oneof != nil {
		if !integer {
			b.Fail(n, "BINDING", "oneof is supported on strings and integers only")
		}
		values := make([]any, len(rules.oneof))
		for i, value := range rules.oneof {
			values[i] = parse(value)
		}
		out["enum"] = values
	}
	if rules.required && !excludesZero {
		out["not"] = map[string]any{"const": 0}
	}
}
