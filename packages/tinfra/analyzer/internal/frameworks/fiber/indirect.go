package fiber

import (
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

// appCacheKey permite usar el app solo como clave en las operaciones admitidas de sync.Map.
func (a *analyzer) appCacheKey(call *ast.CallExpr, indices map[int]bool) bool {
	if len(indices) != 1 || !indices[0] {
		return false
	}
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || (sel.Sel.Name != "Load" && sel.Sel.Name != "LoadOrStore") {
		return false
	}
	selection := a.TypesInfo.Selections[sel]
	if selection == nil || selection.Obj().Pkg() == nil || selection.Obj().Pkg().Path() != "sync" {
		return false
	}
	sig, ok := selection.Obj().Type().(*types.Signature)
	if !ok || sig.Recv() == nil {
		return false
	}
	ptr, ok := sig.Recv().Type().(*types.Pointer)
	if !ok {
		return false
	}
	named, ok := ptr.Elem().(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == "sync" && named.Obj().Name() == "Map"
}

// boundExpr conserva el propietario del AST al pasar argumentos entre paquetes.
type boundExpr struct {
	owner *analyzer
	expr  ast.Expr
}

// indirectRoutes sigue únicamente el app devuelto y rechaza registros ambiguos.
func (a *analyzer) indirectRoutes(constructor *ast.CallExpr, selected []gosource.Selection) map[string][]route {
	owner, fn := a.routeFunction(constructor)
	if owner == nil || fn.Body == nil {
		a.Fail(constructor, "ROUTER", "cannot resolve app constructor")
	}
	var returned types.Object
	for _, stmt := range fn.Body.List {
		if ret, ok := stmt.(*ast.ReturnStmt); ok && len(ret.Results) == 1 {
			id, ok := ret.Results[0].(*ast.Ident)
			if !ok || (returned != nil && returned != owner.Object(id)) {
				owner.Fail(ret, "ROUTER", "ambiguous returned app")
			}
			returned = owner.Object(id)
		}
	}
	created := false
	for _, stmt := range fn.Body.List {
		if as, ok := stmt.(*ast.AssignStmt); ok && as.Tok == token.DEFINE && len(as.Lhs) == 1 && len(as.Rhs) == 1 {
			id, iok := as.Lhs[0].(*ast.Ident)
			call, cok := as.Rhs[0].(*ast.CallExpr)
			if iok && cok && owner.Object(id) == returned && owner.fiberNew(call) {
				created = true
			}
		}
	}
	if !created {
		owner.Fail(fn, "ROUTER", "constructor must return its locally created Fiber app")
	}
	// Solo importan los registros del método seleccionado; otros métodos no pueden colisionar.
	wanted := map[string]bool{}
	methods := map[string]bool{}
	for _, s := range selected {
		methods[selectedMethod(s)] = true
		wanted[selectedMethod(s)+" "+gosource.RouteKey(s.Path)] = true
	}
	type candidate struct {
		owner    *analyzer
		call     *ast.CallExpr
		bindings map[types.Object]boundExpr
	}
	matches := map[string][]candidate{}
	out := map[string][]route{}
	active := map[*ast.FuncDecl]bool{}
	visits := 0
	var visit func(*analyzer, *ast.FuncDecl, map[types.Object]bool, map[types.Object]boundExpr, bool)
	visit = func(cur *analyzer, f *ast.FuncDecl, tracked map[types.Object]bool, bindings map[types.Object]boundExpr, conditional bool) {
		if f.Body == nil || active[f] || visits >= 128 {
			cur.Fail(f, "ROUTER", "recursive or unresolved registration graph")
		}
		visits++
		active[f] = true
		defer delete(active, f)
		// Una lectura escalar de Config no expone referencias mutables del app.
		scalarConfig := map[*ast.CallExpr]bool{}
		ast.Inspect(f.Body, func(n ast.Node) bool {
			sel, ok := n.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			call, ok := sel.X.(*ast.CallExpr)
			if !ok {
				return true
			}
			if _, ok := cur.method(call, "Config"); !ok {
				return true
			}
			typ := cur.TypesInfo.TypeOf(sel)
			if typ != nil {
				if _, ok := typ.Underlying().(*types.Basic); ok {
					scalarConfig[call] = true
				}
			}
			return true
		})
		var controls []ast.Node
		ast.Inspect(f.Body, func(n ast.Node) bool {
			if g, ok := n.(*ast.IfStmt); ok && cur.nilGuard(g) {
				return true
			}
			switch n.(type) {
			case *ast.IfStmt, *ast.ForStmt, *ast.RangeStmt, *ast.SwitchStmt, *ast.TypeSwitchStmt, *ast.SelectStmt:
				controls = append(controls, n)
			}
			return true
		})
		isConditional := func(n ast.Node) bool {
			if conditional {
				return true
			}
			for _, c := range controls {
				if c.Pos() < n.Pos() && n.End() <= c.End() {
					return true
				}
			}
			return false
		}
		mutated := map[types.Object]bool{}
		ast.Inspect(f.Body, func(n ast.Node) bool {
			if _, ok := n.(*ast.FuncLit); ok {
				return false
			}
			if as, ok := n.(*ast.AssignStmt); ok && as.Tok != token.DEFINE {
				for _, lhs := range as.Lhs {
					if id, ok := lhs.(*ast.Ident); ok {
						obj := cur.Object(id)
						mutated[obj] = true
						if tracked[obj] {
							cur.Fail(as, "ROUTER", "tracked app is reassigned")
						}
					}
				}
			}
			return true
		})
		for _, stmt := range f.Body.List {
			if as, ok := stmt.(*ast.AssignStmt); ok && len(as.Lhs) == 1 && len(as.Rhs) == 1 {
				if id, ok := as.Lhs[0].(*ast.Ident); ok {
					bindings[cur.Object(id)] = boundExpr{cur, as.Rhs[0]}
				}
			}
		}
		ast.Inspect(f.Body, func(n ast.Node) bool {
			if _, ok := n.(*ast.FuncLit); ok {
				return false
			}
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			if sel, verb, ok := cur.registration(call); ok && methods[verb] {
				id, ok := sel.X.(*ast.Ident)
				if !ok || !tracked[cur.Object(id)] {
					return true
				}
				if len(call.Args) < 2 {
					cur.Fail(call, "ROUTE", "route requires a handler")
				}
				path, ok := gosource.Literal(call.Args[0])
				if !ok {
					cur.Fail(call, "ROUTE", "route path must be literal")
				}
				if !gosource.ValidRoute(path) {
					for wantedKey := range wanted {
						verbKey, key, _ := strings.Cut(wantedKey, " ")
						if verbKey != verb {
							continue
						}
						prefix := gosource.RouteKey(path)
						if i := strings.IndexAny(prefix, ":*+?"); i >= 0 {
							prefix = prefix[:i]
						}
						possible := strings.HasPrefix(key, prefix) || strings.HasPrefix(prefix, key)
						if possible {
							cur.Fail(call, "ROUTE", "dynamic route may overlap selected path")
						}
					}
					return true
				}
				key := verb + " " + gosource.RouteKey(path)
				if !wanted[key] {
					return true
				}
				if isConditional(call) {
					cur.Fail(call, "ROUTE", "conditional registration is ambiguous")
				}
				for _, arg := range call.Args[1:] {
					var id *ast.Ident
					switch e := arg.(type) {
					case *ast.Ident:
						id = e
					case *ast.SelectorExpr:
						id, _ = e.X.(*ast.Ident)
					}
					if id != nil && mutated[cur.Object(id)] {
						cur.Fail(arg, "ROUTE", "route handler or middleware is reassigned")
					}
				}
				matches[key] = append(matches[key], candidate{cur, call, bindings})
				return true
			}
			if sel, ok := call.Fun.(*ast.SelectorExpr); ok {
				if id, ok := sel.X.(*ast.Ident); ok && tracked[cur.Object(id)] {
					switch sel.Sel.Name {
					case "Use", "Server", "Get", "Post", "Head", "Delete", "Put", "Patch", "Options":
					case "GetRoutes":
						if _, ok := cur.method(call, "GetRoutes"); !ok {
							cur.Fail(call, "ROUTER", "unsupported operation on tracked app")
						}
					case "Config":
						if !scalarConfig[call] {
							cur.Fail(call, "ROUTER", "unsupported operation on tracked app")
						}
					default:
						cur.Fail(call, "ROUTER", "unsupported operation on tracked app")
					}
				}
			}
			for _, arg := range call.Args {
				if id, ok := arg.(*ast.Ident); ok && mutated[cur.Object(id)] {
					if named, ok := cur.Object(id).Type().(*types.Named); ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == fiber && named.Obj().Name() == "Handler" {
						cur.Fail(arg, "MIDDLEWARE", "middleware binding is reassigned")
					}
				}
			}
			indices := map[int]bool{}
			for i, arg := range call.Args {
				if id, ok := arg.(*ast.Ident); ok && tracked[cur.Object(id)] {
					indices[i] = true
				}
			}
			if len(indices) == 0 {
				return true
			}
			if cur.appCacheKey(call, indices) {
				return true
			}
			next, target := cur.routeFunction(call)
			if next == nil || target.Type.Params == nil {
				cur.Fail(call, "ROUTER", "cannot resolve function receiving the tracked app")
			}
			params := map[types.Object]bool{}
			args := map[types.Object]boundExpr{}
			index := 0
			for _, field := range target.Type.Params.List {
				if len(field.Names) == 0 {
					index++
					continue
				}
				for _, name := range field.Names {
					if index < len(call.Args) {
						obj := next.Object(name)
						if indices[index] {
							params[obj] = true
						}
						arg := boundExpr{cur, call.Args[index]}
						if id, ok := call.Args[index].(*ast.Ident); ok {
							if b, found := bindings[cur.Object(id)]; found {
								arg = b
							}
						}
						args[obj] = arg
					}
					index++
				}
			}
			if len(params) > 0 {
				visit(next, target, params, args, isConditional(call))
			}
			return true
		})
	}
	visit(owner, fn, map[types.Object]bool{returned: true}, map[types.Object]boundExpr{}, false)
	for _, s := range selected {
		verb := selectedMethod(s)
		candidates := matches[verb+" "+gosource.RouteKey(s.Path)]
		if len(candidates) > 1 {
			r := candidates[0]
			r.owner.Fail(r.call, "ROUTE", "multiple static "+verb+" registrations")
		}
		if len(candidates) == 0 {
			continue
		}
		r := candidates[0]
		call, cur := r.call, r.owner
		last := call.Args[len(call.Args)-1]
		handlerOwner, handler := cur.resolveHandler(last)
		if handler == nil {
			handlerOwner, handler = cur.handlerFactory(last)
		}
		if handler == nil || handler.Body == nil {
			cur.Fail(call, "ROUTE", "cannot resolve declared route handler")
		}
		headers := []gosource.Header{}
		for _, m := range call.Args[1 : len(call.Args)-1] {
			headers = append(headers, cur.middlewareHeader(m, r.bindings)...)
		}
		path, _ := gosource.Literal(call.Args[0])
		out[verb+" "+gosource.RouteKey(s.Path)] = append(out[verb+" "+gosource.RouteKey(s.Path)], route{call: call, path: path, handler: handler, owner: handlerOwner, routeOwner: cur, headers: headers})
	}
	return out
}
