package fiber

import (
	"go/ast"
	"go/constant"
	"go/types"

	"tinfra.internal/discovery-go/internal/gosource"
)

func (a *analyzer) response(ret *ast.ReturnStmt, s *handlerState) gosource.Response {
	if len(ret.Results) != 1 {
		a.Fail(ret, "RESPONSE", "expected one JSON response")
	}
	call, ok := ret.Results[0].(*ast.CallExpr)
	if !ok {
		a.Fail(ret, "RESPONSE", "expected status JSON response")
	}
	if inlined, ok := a.inlineWriter(call, s); ok {
		return inlined
	}
	jsonSel, ok := a.method(call, "JSON")
	if !ok || len(call.Args) != 1 {
		a.Fail(ret, "RESPONSE", "expected Fiber JSON response")
	}
	statusCall, ok := jsonSel.X.(*ast.CallExpr)
	if !ok {
		a.Fail(ret, "RESPONSE", "expected explicit status")
	}
	statusSel, ok := a.method(statusCall, "Status")
	if !ok || len(statusCall.Args) != 1 || !a.isContext(statusSel.X, s) {
		a.Fail(ret, "RESPONSE", "expected explicit context status")
	}
	value := a.TypesInfo.Types[statusCall.Args[0]].Value
	if value == nil || value.Kind() != constant.Int {
		a.Fail(statusCall.Args[0], "RESPONSE", "status must be a constant integer")
	}
	statusValue, ok := constant.Int64Val(value)
	if !ok || statusValue < 100 || statusValue > 599 {
		a.Fail(statusCall.Args[0], "RESPONSE", "invalid HTTP status")
	}
	status := int(statusValue)
	for _, r := range s.responses {
		if r.Status == status {
			a.Fail(ret, "RESPONSE", "duplicate response status")
		}
	}
	obj, ok := call.Args[0].(*ast.CompositeLit)
	if !ok {
		a.Fail(ret, "RESPONSE", "expected Fiber Map literal")
	}
	named, ok := a.TypesInfo.TypeOf(obj).(*types.Named)
	if !ok || named.Obj().Pkg() == nil || named.Obj().Pkg().Path() != fiber || named.Obj().Name() != "Map" {
		a.Fail(ret, "RESPONSE", "expected Fiber Map literal")
	}
	props := map[string]any{}
	required := []string{}
	for _, entry := range obj.Elts {
		kv, ok := entry.(*ast.KeyValueExpr)
		if !ok {
			a.Fail(entry, "RESPONSE", "expected keyed map entry")
		}
		key, ok := gosource.Literal(kv.Key)
		if !ok {
			a.Fail(entry, "RESPONSE", "response key must be a string literal")
		}
		if _, exists := props[key]; exists {
			a.Fail(entry, "RESPONSE", "duplicate response key")
		}
		if value, ok := gosource.Literal(kv.Value); ok {
			props[key] = map[string]any{"type": "string", "const": value}
		} else if a.bindingErrorValue(kv.Value, s) {
			props[key] = map[string]any{"type": "string"}
		} else if id, ok := kv.Value.(*ast.Ident); ok && s.strings[a.Object(id)] {
			props[key] = map[string]any{"type": "string"}
		} else {
			sel, ok := kv.Value.(*ast.SelectorExpr)
			if !ok {
				a.Fail(entry, "RESPONSE", "expected literal or bound string field")
			}
			id, ok := sel.X.(*ast.Ident)
			if !ok {
				a.Fail(entry, "RESPONSE", "expected proven string field")
			}
			fields := s.fields
			if a.Object(id) == s.result && s.found == nil {
				fields = s.resultFields
			} else if a.Object(id) != s.local {
				a.Fail(entry, "RESPONSE", "expected proven string field")
			}
			selection := a.TypesInfo.Selections[sel]
			if selection == nil {
				a.Fail(entry, "RESPONSE", "unknown field")
			}
			if _, ok := fields[selection.Obj()]; !ok {
				a.Fail(entry, "RESPONSE", "field is not JSON-visible")
			}
			props[key] = map[string]any{"type": "string"}
		}
		required = append(required, key)
	}
	sortStrings(required)
	return gosource.Response{Status: status, At: a.Loc(call), Schema: map[string]any{"type": "object", "properties": props, "required": required}}
}
