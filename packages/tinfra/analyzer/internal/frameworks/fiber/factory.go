package fiber

import (
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

func selectedMethod(s gosource.Selection) string {
	if s.Method == "" {
		return "POST"
	}
	return s.Method
}

// registration reconoce app.Get/Post/Put/Patch/Delete de Fiber y devuelve el verbo HTTP.
func (a *analyzer) registration(call *ast.CallExpr) (*ast.SelectorExpr, string, bool) {
	for _, name := range []string{"Get", "Post", "Put", "Patch", "Delete"} {
		if sel, ok := a.method(call, name); ok {
			return sel, strings.ToUpper(name), true
		}
	}
	return nil, "", false
}

// nilGuard acepta solo `if x != nil { ... }` sin init ni else: protege dependencias opcionales
// y no puede elegir entre dos registros distintos de la misma ruta.
func (a *analyzer) nilGuard(g *ast.IfStmt) bool {
	cond, ok := g.Cond.(*ast.BinaryExpr)
	if !ok || g.Init != nil || g.Else != nil || cond.Op != token.NEQ || !a.TypesInfo.Types[cond.Y].IsNil() {
		return false
	}
	switch cond.X.(type) {
	case *ast.Ident, *ast.SelectorExpr:
		return true
	}
	return false
}

// handlerFactory resuelve `pkg.NewX(deps...)` a la clausura fiber.Handler que devuelve.
// Antes del return solo se admiten declaraciones; los argumentos de la fábrica se ignoran
// porque la forma del request y de la respuesta sale únicamente del cuerpo de la clausura.
func (a *analyzer) handlerFactory(expr ast.Expr) (*analyzer, *ast.FuncDecl) {
	call, ok := expr.(*ast.CallExpr)
	if !ok {
		return nil, nil
	}
	owner, fn := a.routeFunction(call)
	if owner == nil || fn.Body == nil {
		return nil, nil
	}
	if !plainHandler(a.TypesInfo.TypeOf(call)) {
		a.Fail(call, "HANDLER", "route handler factory must return fiber.Handler")
	}
	if fn.Type.TypeParams != nil {
		owner.Fail(fn, "HANDLER", "generic handler factory is unsupported")
	}
	list := fn.Body.List
	if len(list) == 0 {
		owner.Fail(fn, "HANDLER", "handler factory must return a function literal")
	}
	for _, stmt := range list[:len(list)-1] {
		if d, ok := stmt.(*ast.DeclStmt); !ok || d.Decl.(*ast.GenDecl).Tok != token.TYPE {
			owner.Fail(stmt, "HANDLER", "handler factory may only declare types before returning its handler")
		}
	}
	ret, ok := list[len(list)-1].(*ast.ReturnStmt)
	if !ok || len(ret.Results) != 1 {
		owner.Fail(fn, "HANDLER", "handler factory must return a function literal")
	}
	lit, ok := ret.Results[0].(*ast.FuncLit)
	if !ok {
		owner.Fail(ret, "HANDLER", "handler factory must return a function literal")
	}
	return owner, &ast.FuncDecl{Name: fn.Name, Type: lit.Type, Body: lit.Body}
}

// plainHandler comprueba func(fiber.Ctx) error; fiber.Handler es un alias de esa firma.
func plainHandler(t types.Type) bool {
	if t == nil {
		return false
	}
	sig, ok := types.Unalias(t).Underlying().(*types.Signature)
	if !ok || sig.Params().Len() != 1 || sig.Results().Len() != 1 || sig.Variadic() {
		return false
	}
	ctx, ok := types.Unalias(sig.Params().At(0).Type()).(*types.Named)
	return ok && ctx.Obj().Pkg() != nil && ctx.Obj().Pkg().Path() == fiber && ctx.Obj().Name() == "Ctx" && types.Identical(sig.Results().At(0).Type(), types.Universe.Lookup("error").Type())
}
