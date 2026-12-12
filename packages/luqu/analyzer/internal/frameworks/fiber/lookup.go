package fiber

import (
	"go/ast"
	"go/token"
	"go/types"
)

// lookup accepts a local function of a validated string returning a record and bool.
func (a *analyzer) lookup(stmt *ast.AssignStmt, s *handlerState) {
	if s.result != nil || stmt.Tok != token.DEFINE || len(stmt.Lhs) != 2 || len(stmt.Rhs) != 1 {
		a.Fail(stmt, "LOOKUP", "expected one local lookup")
	}
	result, rok := stmt.Lhs[0].(*ast.Ident)
	found, fok := stmt.Lhs[1].(*ast.Ident)
	call, cok := stmt.Rhs[0].(*ast.CallExpr)
	if !rok || !fok || !cok || result.Name == "_" || found.Name == "_" || len(call.Args) != 1 {
		a.Fail(stmt, "LOOKUP", "expected typed lookup results")
	}
	fnID, ok := call.Fun.(*ast.Ident)
	if !ok {
		a.Fail(stmt, "LOOKUP", "expected local lookup function")
	}
	fn := a.funcs[a.Object(fnID)]
	if fn == nil || fn.Body == nil {
		a.Fail(stmt, "LOOKUP", "expected local lookup function")
	}
	arg, ok := call.Args[0].(*ast.SelectorExpr)
	if !ok {
		a.Fail(stmt, "LOOKUP", "expected validated field")
	}
	id, ok := arg.X.(*ast.Ident)
	selection := a.TypesInfo.Selections[arg]
	if !ok || a.Object(id) != s.local || selection == nil {
		a.Fail(stmt, "LOOKUP", "expected validated field")
	}
	f, ok := s.fields[selection.Obj()]
	if !ok || !s.required[f.name] {
		a.Fail(stmt, "LOOKUP", "expected validated field")
	}
	sig, ok := a.Object(fnID).Type().(*types.Signature)
	if !ok || sig.Params().Len() != 1 || sig.Results().Len() != 2 || !types.Identical(sig.Params().At(0).Type(), types.Typ[types.String]) || !types.Identical(sig.Results().At(1).Type(), types.Typ[types.Bool]) {
		a.Fail(stmt, "LOOKUP", "expected string lookup and record, bool results")
	}
	s.result = a.Object(result)
	s.resultFields = a.fields(stmt, sig.Results().At(0).Type())
	s.found = a.Object(found)
}

func (a *analyzer) lookupGuard(g *ast.IfStmt, s *handlerState) {
	cond, ok := g.Cond.(*ast.UnaryExpr)
	if !ok || cond.Op != token.NOT || g.Init != nil || g.Else != nil {
		a.Fail(g, "LOOKUP", "expected missing-result guard")
	}
	id, ok := cond.X.(*ast.Ident)
	if !ok || a.Object(id) != s.found {
		a.Fail(g, "LOOKUP", "expected missing-result guard")
	}
	r := a.early(g, s)
	if r.Status < 400 {
		a.Fail(g, "LOOKUP", "missing-result guard must return an error status")
	}
	s.responses = append(s.responses, r)
	s.found = nil
}
