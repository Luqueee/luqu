package fiber

import (
	"go/ast"
	"go/constant"
	"go/types"

	"tinfra.internal/discovery-go/internal/gosource"
)

// bodyBinding selecciona la ruta estricta de eco solo para Bind().Body.
func bodyBinding(stmt ast.Stmt) bool {
	guard, ok := stmt.(*ast.IfStmt)
	if !ok {
		return false
	}
	assign, ok := guard.Init.(*ast.AssignStmt)
	if !ok || len(assign.Rhs) != 1 {
		return false
	}
	call, ok := assign.Rhs[0].(*ast.CallExpr)
	if !ok {
		return false
	}
	sel, ok := call.Fun.(*ast.SelectorExpr)
	return ok && sel.Sel.Name == "Body"
}

// bindingErrorValue admite solo el error producido por el bind comprobado.
func (a *analyzer) bindingErrorValue(expr ast.Expr, s *handlerState) bool {
	if s.bindingError == nil {
		return false
	}
	call, ok := expr.(*ast.CallExpr)
	if !ok || len(call.Args) != 0 {
		return false
	}
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || sel.Sel.Name != "Error" {
		return false
	}
	id, ok := sel.X.(*ast.Ident)
	return ok && a.Object(id) == s.bindingError
}

// boundEcho modela la rama JSON de Bind().Body, no los formatos de formulario.
func (a *analyzer) boundEcho(fn *ast.FuncDecl, s *handlerState) (gosource.Body, []gosource.Response) {
	stmts := fn.Body.List
	if len(stmts) != 3 {
		a.Fail(fn, "HANDLER", "bound echo requires declaration, binding and return")
	}
	guard := stmts[1].(*ast.IfStmt)
	at := a.binding(guard, s, "Body")
	if s.responses[0].Status < 400 {
		a.Fail(guard, "RESPONSE", "binding failure must return an error status")
	}
	output, status := a.echoReturn(stmts[2], s)
	input := a.echoInput(fn, s.local.Type())
	s.responses = append(s.responses, gosource.Response{Status: status, At: a.Loc(output), Schema: a.TypedSchema(output, s.local.Type(), false, map[types.Type]bool{})})
	return gosource.Body{At: a.Loc(at), Schema: input}, s.responses
}

func (a *analyzer) echoReturn(stmt ast.Stmt, s *handlerState) (*ast.CallExpr, int) {
	ret, ok := stmt.(*ast.ReturnStmt)
	if !ok || len(ret.Results) != 1 {
		a.Fail(stmt, "RESPONSE", "expected bound JSON return")
	}
	call, ok := ret.Results[0].(*ast.CallExpr)
	if !ok {
		a.Fail(ret, "RESPONSE", "expected bound JSON return")
	}
	json, ok := a.method(call, "JSON")
	if !ok || len(call.Args) != 1 {
		a.Fail(ret, "RESPONSE", "expected bound JSON return")
	}
	id, ok := call.Args[0].(*ast.Ident)
	if !ok || a.Object(id) != s.local {
		a.Fail(ret, "RESPONSE", "expected unchanged bound value")
	}
	statusCall, ok := json.X.(*ast.CallExpr)
	if !ok {
		a.Fail(ret, "RESPONSE", "expected explicit status")
	}
	statusSel, ok := a.method(statusCall, "Status")
	if !ok || len(statusCall.Args) != 1 || !a.isContext(statusSel.X, s) {
		a.Fail(ret, "RESPONSE", "expected explicit context status")
	}
	value := a.TypesInfo.Types[statusCall.Args[0]].Value
	if value == nil || value.Kind() != constant.Int {
		a.Fail(ret, "RESPONSE", "expected constant success status")
	}
	status, ok := constant.Int64Val(value)
	if !ok || status < 200 || status >= 300 || status == 204 || status == 205 {
		a.Fail(ret, "RESPONSE", "expected constant success status")
	}
	return call, int(status)
}

func (a *analyzer) echoInput(at ast.Node, typ types.Type) any {
	st, ok := typ.Underlying().(*types.Struct)
	if !ok {
		a.Fail(at, "BODY", "bound value must be a struct")
	}
	for i := range st.NumFields() {
		field := st.Field(i)
		if !field.Exported() {
			continue
		}
		a.RejectCustomDecoder(at, field.Type())
		basic, ok := field.Type().Underlying().(*types.Basic)
		if !ok || basic.Info()&(types.IsString|types.IsInteger) == 0 {
			a.Fail(at, "BODY", "bound echo requires flat string or integer fields")
		}
	}
	input := a.TypedSchema(at, typ, true, map[types.Type]bool{}).(map[string]any)
	props := input["properties"].(map[string]any)
	for name, schema := range props {
		props[name] = map[string]any{"anyOf": []any{schema, map[string]any{"type": "null"}}}
	}
	return map[string]any{"anyOf": []any{input, map[string]any{"type": "null"}}}
}
