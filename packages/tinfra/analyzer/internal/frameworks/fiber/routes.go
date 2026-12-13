package fiber

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

type route struct {
	call       *ast.CallExpr
	path       string
	handler    *ast.FuncDecl
	owner      *analyzer
	routeOwner *analyzer
	headers    []gosource.Header
}

func (a *analyzer) fiberNew(call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || sel.Sel.Name != "New" {
		return false
	}
	obj := a.TypesInfo.Uses[sel.Sel]
	return obj != nil && obj.Pkg() != nil && obj.Pkg().Path() == fiber
}
func (a *analyzer) rejectRouterUse(node ast.Node, roots map[types.Object]string) {
	ast.Inspect(node, func(n ast.Node) bool {
		if call, ok := n.(*ast.CallExpr); ok {
			for _, name := range []string{"Listen", "Listener"} {
				if sel, ok := a.method(call, name); ok {
					if id, ok := sel.X.(*ast.Ident); ok {
						if _, tracked := roots[a.Object(id)]; tracked {
							for _, arg := range call.Args {
								a.rejectRouterUse(arg, roots)
							}
							return false
						}
					}
				}
			}
		}
		if id, ok := n.(*ast.Ident); ok {
			if _, tracked := roots[a.Object(id)]; tracked {
				a.Fail(id, "ROUTER", "unsupported use of tracked router")
			}
		}
		return true
	})
}

func (a *analyzer) routes(selected []gosource.Selection) map[string][]route {
	out := map[string][]route{}
	roots := map[types.Object]string{}
	var mainFn *ast.FuncDecl
	var indirectApp *ast.CallExpr
	for obj, fn := range a.funcs {
		if obj.Name() == "main" {
			mainFn = fn
		}
	}
	if mainFn == nil || mainFn.Body == nil {
		panic(&gosource.Diagnostic{Err: fmt.Errorf("main function not found")})
	}
	for _, stmt := range mainFn.Body.List {
		if assign, ok := stmt.(*ast.AssignStmt); ok && assign.Tok == token.DEFINE && len(assign.Lhs) == 1 && len(assign.Rhs) == 1 {
			id, ok := assign.Lhs[0].(*ast.Ident)
			if !ok {
				a.rejectRouterUse(stmt, roots)
				continue
			}
			call, ok := assign.Rhs[0].(*ast.CallExpr)
			if !ok {
				a.rejectRouterUse(stmt, roots)
				continue
			}
			if a.fiberNew(call) {
				if len(call.Args) != 0 {
					a.Fail(call, "ROUTER", "Fiber configuration is unsupported")
				}
				roots[a.Object(id)] = ""
				continue
			}
			if ptr, ok := a.TypesInfo.TypeOf(call).(*types.Pointer); ok {
				if named, ok := ptr.Elem().(*types.Named); ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == fiber && named.Obj().Name() == "App" {
					if indirectApp != nil {
						a.Fail(call, "ROUTER", "multiple app constructors are ambiguous")
					}
					indirectApp = call
				}
			}
			if sel, ok := a.method(call, "Group"); ok {
				parent, ok := sel.X.(*ast.Ident)
				if !ok {
					a.Fail(call, "ROUTER", "group receiver must be a local router")
				}
				prefix, exists := roots[a.Object(parent)]
				if !exists {
					a.Fail(call, "ROUTER", "group receiver is not a known router")
				}
				if len(call.Args) != 1 {
					a.Fail(call, "ROUTER", "group middleware is unsupported")
				}
				path, ok := gosource.Literal(call.Args[0])
				if !ok || !gosource.StaticRoute(path) {
					a.Fail(call, "ROUTER", "group path must be literal and static")
				}
				roots[a.Object(id)] = strings.TrimRight(prefix, "/") + "/" + strings.TrimLeft(path, "/")
				continue
			}
			a.rejectRouterUse(stmt, roots)
			continue
		}
		expr, ok := stmt.(*ast.ExprStmt)
		if !ok {
			a.rejectRouterUse(stmt, roots)
			continue
		}
		call, ok := expr.X.(*ast.CallExpr)
		if !ok {
			a.rejectRouterUse(stmt, roots)
			continue
		}
		var sel *ast.SelectorExpr
		method := ""
		for _, name := range []string{"Get", "Post", "Put", "Patch", "Delete"} {
			if candidate, ok := a.method(call, name); ok {
				sel, method = candidate, strings.ToUpper(name)
				break
			}
		}
		if sel == nil {
			a.rejectRouterUse(stmt, roots)
			continue
		}
		if method != "POST" {
			id, ok := sel.X.(*ast.Ident)
			if !ok {
				continue
			}
			prefix, tracked := roots[a.Object(id)]
			path, literalPath := "", false
			if len(call.Args) > 0 {
				path, literalPath = gosource.Literal(call.Args[0])
			}
			full := strings.TrimRight(prefix, "/") + "/" + strings.TrimLeft(path, "/")
			wanted := false
			for _, s := range selected {
				if s.Method == method && literalPath && gosource.RouteKey(s.Path) == gosource.RouteKey(full) {
					wanted = true
				}
			}
			if !tracked || !wanted {
				continue
			}
		}
		id, ok := sel.X.(*ast.Ident)
		if !ok {
			a.Fail(call, "ROUTE", "route receiver must be a local router")
		}
		prefix, ok := roots[a.Object(id)]
		if !ok {
			a.Fail(call, "ROUTE", "route receiver is not a known router")
		}
		if len(call.Args) != 2 {
			a.Fail(call, "ROUTE", "route requires one direct handler")
		}
		path, ok := gosource.Literal(call.Args[0])
		if !ok || !gosource.ValidRoute(path) {
			a.Fail(call, "ROUTE", "route path must be literal and static or contain unique named parameters")
		}
		var owner *analyzer
		var fn *ast.FuncDecl
		if ident, ok := call.Args[1].(*ast.Ident); ok {
			owner, fn = a, a.funcs[a.Object(ident)]
		} else if method != "POST" {
			owner, fn = a.resolveHandler(call.Args[1])
		}
		if fn == nil || fn.Body == nil {
			a.Fail(call, "ROUTE", "handler must be a declared direct function or method")
		}
		full := strings.TrimRight(prefix, "/") + "/" + strings.TrimLeft(path, "/")
		key := method + " " + gosource.RouteKey(full)
		out[key] = append(out[key], route{call: call, path: full, handler: fn, owner: owner, routeOwner: a})
	}
	if len(roots) == 0 && indirectApp != nil {
		return a.indirectRoutes(indirectApp, selected)
	}
	return out
}
