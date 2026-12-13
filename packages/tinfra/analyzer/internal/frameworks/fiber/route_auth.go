package fiber

import (
	"go/ast"
	"go/constant"
	"go/types"

	"tinfra.internal/discovery-go/internal/gosource"
)

// resolveHandler enlaza el objeto de selección con su declaración local al módulo.
func (a *analyzer) resolveHandler(expr ast.Expr) (*analyzer, *ast.FuncDecl) {
	var obj *types.Func
	switch e := expr.(type) {
	case *ast.Ident:
		obj, _ = a.Object(e).(*types.Func)
	case *ast.SelectorExpr:
		if selection := a.TypesInfo.Selections[e]; selection != nil {
			obj, _ = selection.Obj().(*types.Func)
		} else {
			obj, _ = a.TypesInfo.Uses[e.Sel].(*types.Func)
		}
	}
	if obj == nil || obj.Pkg() == nil {
		return nil, nil
	}
	owner := a
	if obj.Pkg().Path() != a.PkgPath {
		owner = a.routePackage(obj.Pkg().Path())
		if owner == nil {
			return nil, nil
		}
	}
	if decl := owner.funcs[obj]; decl != nil {
		return owner, decl
	}
	sig, ok := obj.Type().(*types.Signature)
	if !ok {
		return nil, nil
	}
	for candidate, decl := range owner.funcs {
		f, ok := candidate.(*types.Func)
		if !ok || f.Name() != obj.Name() {
			continue
		}
		fs, ok := f.Type().(*types.Signature)
		if !ok || (fs.Recv() == nil) != (sig.Recv() == nil) {
			continue
		}
		if fs.Recv() == nil {
			return owner, decl
		}
		if types.TypeString(fs.Recv().Type(), nil) == types.TypeString(sig.Recv().Type(), nil) {
			return owner, decl
		}
	}
	return nil, nil
}

// middlewareHeader informa lecturas de cabecera sin inferir obligatoriedad ni secretos.
func (a *analyzer) middlewareHeader(expr ast.Expr, bindings map[types.Object]boundExpr) []gosource.Header {
	seen := map[types.Object]bool{}
	for {
		id, ok := expr.(*ast.Ident)
		if !ok {
			break
		}
		obj := a.Object(id)
		if seen[obj] {
			a.Fail(expr, "MIDDLEWARE", "cyclic middleware binding")
		}
		seen[obj] = true
		bound, ok := bindings[obj]
		if !ok {
			a.Fail(expr, "MIDDLEWARE", "cannot trace route middleware")
		}
		a, expr = bound.owner, bound.expr
	}
	call, ok := expr.(*ast.CallExpr)
	if !ok {
		a.Fail(expr, "MIDDLEWARE", "expected a declared middleware factory")
	}
	owner, fn := a.routeFunction(call)
	if owner == nil || fn.Body == nil {
		a.Fail(expr, "MIDDLEWARE", "cannot resolve route middleware factory")
	}
	var found *ast.CallExpr
	var next bool
	for _, stmt := range fn.Body.List {
		ret, ok := stmt.(*ast.ReturnStmt)
		if !ok || len(ret.Results) != 1 {
			continue
		}
		closure, ok := ret.Results[0].(*ast.FuncLit)
		if !ok || closure.Type.Params == nil || len(closure.Type.Params.List) != 1 || len(closure.Type.Params.List[0].Names) != 1 {
			continue
		}
		ctx := owner.Object(closure.Type.Params.List[0].Names[0])
		var success *ast.CallExpr
		if len(closure.Body.List) > 0 {
			if last, ok := closure.Body.List[len(closure.Body.List)-1].(*ast.ReturnStmt); ok && len(last.Results) == 1 {
				success, _ = last.Results[0].(*ast.CallExpr)
			}
		}
		returned := map[*ast.CallExpr]bool{}
		ast.Inspect(closure.Body, func(n ast.Node) bool {
			if _, ok := n.(*ast.FuncLit); ok {
				return false
			}
			if r, ok := n.(*ast.ReturnStmt); ok && len(r.Results) == 1 {
				if c, ok := r.Results[0].(*ast.CallExpr); ok {
					returned[c] = true
				}
			}
			return true
		})
		ast.Inspect(closure.Body, func(n ast.Node) bool {
			if _, ok := n.(*ast.FuncLit); ok {
				return false
			}
			if assign, ok := n.(*ast.AssignStmt); ok {
				for _, lhs := range assign.Lhs {
					if id, ok := lhs.(*ast.Ident); ok && owner.Object(id) == ctx {
						owner.Fail(assign, "MIDDLEWARE", "context is reassigned")
					}
				}
			}
			c, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			for _, arg := range c.Args {
				if id, ok := arg.(*ast.Ident); ok && owner.Object(id) == ctx && !returned[c] {
					owner.Fail(c, "MIDDLEWARE", "context escapes middleware")
				}
			}
			sel, ok := c.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			receiver, ok := sel.X.(*ast.Ident)
			if !ok || owner.Object(receiver) != ctx {
				return true
			}
			if _, ok := owner.method(c, "Next"); ok && c == success {
				next = true
			}
			if len(c.Args) != 1 {
				return true
			}
			if _, ok := owner.method(c, "Get"); !ok {
				return true
			}
			val := owner.TypesInfo.Types[c.Args[0]].Value
			if val != nil && val.Kind() == constant.String && constant.StringVal(val) == "Authorization" {
				found = c
			}
			return true
		})
	}
	if found == nil || !next {
		a.Fail(expr, "MIDDLEWARE", "unsupported route middleware; expected Authorization read and continuation")
	}
	// Una lectura no demuestra que la ausencia de cabecera sea rechazada.
	return []gosource.Header{{Name: "Authorization", At: owner.Loc(found), Required: false}}
}
