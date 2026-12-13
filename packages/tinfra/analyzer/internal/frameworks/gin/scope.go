package gin

import (
	"cmp"
	"go/ast"
	"go/types"
	"slices"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

// router is a tracked engine or group; auth is the BasicAuth middleware in effect.
// problem records middleware that cannot be modelled; it only fails the selected routes registered after it.
type router struct {
	prefix  string
	auth    *ast.CallExpr
	problem *problem
}

type problem struct {
	at      ast.Node
	message string
}

type route struct {
	call    *ast.CallExpr
	path    string
	handler ast.Expr
	auth    *ast.CallExpr
}

type scope struct {
	*analyzer
	wanted   map[string]bool
	routes   map[string][]route
	visiting map[*ast.FuncDecl]bool
}

// joinPath mirrors Gin's path joining for a group prefix and a relative path.
func joinPath(prefix, path string) string {
	if path == "" {
		return cmp.Or(prefix, "/")
	}
	return strings.TrimRight(prefix, "/") + "/" + strings.TrimLeft(path, "/")
}

// routes collects the selected route registrations reachable from main.
func (a *analyzer) routes(selected []gosource.Selection) map[string][]route {
	s := &scope{analyzer: a, wanted: map[string]bool{}, routes: map[string][]route{}, visiting: map[*ast.FuncDecl]bool{}}
	for _, selection := range selected {
		s.wanted[selection.Method+" "+selection.Path] = true
	}
	for obj, fn := range a.funcs {
		if obj.Name() == "main" && fn.Recv == nil && fn.Body != nil {
			s.scan(fn.Body.List, map[types.Object]router{})
			return s.routes
		}
	}
	panic(&gosource.Diagnostic{Message: "main function not found"})
}

// scan interprets statements in order; any other use of a tracked router is rejected.
func (s *scope) scan(stmts []ast.Stmt, routers map[types.Object]router) {
	for _, stmt := range stmts {
		switch n := stmt.(type) {
		case *ast.BlockStmt:
			s.scan(n.List, routers)
		case *ast.AssignStmt:
			s.assign(n, routers)
		case *ast.ExprStmt:
			s.expr(n, routers)
		default:
			s.rejectUse(stmt, routers)
		}
	}
}

func (s *scope) assign(n *ast.AssignStmt, routers map[types.Object]router) {
	if len(n.Lhs) != 1 || len(n.Rhs) != 1 {
		s.rejectUse(n, routers)
		return
	}
	id, named := n.Lhs[0].(*ast.Ident)
	call, isCall := n.Rhs[0].(*ast.CallExpr)
	if !named || !isCall {
		s.rejectUse(n, routers)
		return
	}
	if name := s.function(call); name == "New" || name == "Default" {
		if len(call.Args) != 0 {
			s.Fail(call, "ROUTER", "Gin engine options are unsupported")
		}
		routers[s.Object(id)] = router{}
		return
	}
	if recv, name := s.method(call); name == "Group" {
		routers[s.Object(id)] = s.group(call, recv, routers)
		return
	}
	if ginPointer(s.TypesInfo.TypeOf(call), "Engine") {
		routers[s.Object(id)] = s.factory(call)
		return
	}
	s.rejectUse(n, routers)
}

func (s *scope) tracked(e ast.Expr, routers map[types.Object]router) (*ast.Ident, router, bool) {
	id, ok := e.(*ast.Ident)
	if !ok {
		return nil, router{}, false
	}
	rt, ok := routers[s.Object(id)]
	return id, rt, ok
}

func (s *scope) group(call *ast.CallExpr, recv ast.Expr, routers map[types.Object]router) router {
	_, parent, ok := s.tracked(recv, routers)
	if !ok {
		s.Fail(call, "ROUTER", "group receiver is not a known router")
	}
	path, ok := s.constString(call.Args[0])
	if !ok || !gosource.StaticRoute(path) {
		s.Fail(call, "ROUTER", "group path must be literal and static")
	}
	child := s.middleware(parent, call.Args[1:])
	child.prefix = joinPath(parent.prefix, path)
	return child
}

// middleware applies handlers to a router. gin.BasicAuth is the one middleware whose effect
// on the contract is known; anything else marks the router so selected routes behind it are rejected.
func (s *scope) middleware(rt router, args []ast.Expr) router {
	for _, arg := range args {
		call, ok := arg.(*ast.CallExpr)
		switch {
		case !ok || s.function(call) != "BasicAuth":
			rt.problem = cmp.Or(rt.problem, &problem{arg, "unsupported middleware; only gin.BasicAuth is recognized"})
		case rt.auth != nil:
			rt.problem = cmp.Or(rt.problem, &problem{arg, "multiple authentication middleware are unsupported"})
		default:
			rt.auth = call
		}
	}
	return rt
}

// factory interprets a declared function that builds and returns the engine.
func (s *scope) factory(call *ast.CallExpr) router {
	var fn *ast.FuncDecl
	if id, ok := call.Fun.(*ast.Ident); ok {
		fn = s.funcs[s.Object(id)]
	}
	if fn == nil || fn.Body == nil || len(fn.Body.List) == 0 || len(call.Args) != 0 || s.visiting[fn] {
		s.Fail(call, "ROUTER", "router factory must be a declared function without arguments")
	}
	s.visiting[fn] = true
	defer delete(s.visiting, fn)
	routers := map[types.Object]router{}
	last := len(fn.Body.List) - 1
	s.scan(fn.Body.List[:last], routers)
	ret, ok := fn.Body.List[last].(*ast.ReturnStmt)
	if !ok || len(ret.Results) != 1 {
		s.Fail(fn, "ROUTER", "router factory must end by returning its engine")
	}
	_, rt, ok := s.tracked(ret.Results[0], routers)
	if !ok || rt.prefix != "" {
		s.Fail(ret, "ROUTER", "router factory must return its engine")
	}
	return rt
}

func (s *scope) expr(n *ast.ExprStmt, routers map[types.Object]router) {
	if call, ok := n.X.(*ast.CallExpr); ok {
		recv, name := s.method(call)
		if id, rt, tracked := s.tracked(recv, routers); tracked {
			s.routerCall(call, name, id, rt, routers)
			return
		}
	}
	s.rejectUse(n, routers)
}

func (s *scope) routerCall(call *ast.CallExpr, name string, id *ast.Ident, rt router, routers map[types.Object]router) {
	switch name {
	case "GET", "POST", "PUT", "PATCH", "DELETE":
		s.register(call, name, rt)
	case "Use":
		routers[s.Object(id)] = s.middleware(rt, call.Args)
	case "Run", "RunTLS", "RunListener":
		s.rejectArgs(call, routers)
	default:
		s.Fail(call, "ROUTER", "unsupported router method "+name)
	}
}

// register records a route only when it is selected; other routes are not interpreted.
func (s *scope) register(call *ast.CallExpr, method string, rt router) {
	path, ok := s.constString(call.Args[0])
	full := joinPath(rt.prefix, path)
	if !ok || !s.wanted[method+" "+full] {
		return
	}
	if !gosource.ValidRoute(full) {
		s.Fail(call, "ROUTE", "route path must be static or contain unique named parameters")
	}
	last := len(call.Args) - 1
	if last < 1 {
		s.Fail(call, "ROUTE", "route requires a handler")
	}
	rt = s.middleware(rt, call.Args[1:last])
	if rt.problem != nil {
		s.Fail(rt.problem.at, "MIDDLEWARE", rt.problem.message)
	}
	key := method + " " + full
	s.routes[key] = append(s.routes[key], route{call: call, path: full, handler: call.Args[last], auth: rt.auth})
}

// rejectUse fails when a tracked router appears anywhere except where it starts serving.
func (s *scope) rejectUse(node ast.Node, routers map[types.Object]router) {
	ast.Inspect(node, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.CallExpr:
			if s.serves(n, routers) {
				s.rejectArgs(n, routers)
				return false
			}
		case *ast.Ident:
			if _, tracked := routers[s.Object(n)]; tracked {
				s.Fail(n, "ROUTER", "unsupported use of tracked router")
			}
		}
		return true
	})
}

// serves recognizes Run, RunTLS and RunListener on a tracked router, and net/http serving a tracked router.
func (s *scope) serves(call *ast.CallExpr, routers map[types.Object]router) bool {
	if recv, name := s.method(call); slices.Contains([]string{"Run", "RunTLS", "RunListener"}, name) {
		_, _, tracked := s.tracked(recv, routers)
		return tracked
	}
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	fn, ok := s.TypesInfo.Uses[sel.Sel].(*types.Func)
	return ok && fn.Pkg() != nil && fn.Pkg().Path() == "net/http" && slices.Contains([]string{"ListenAndServe", "ListenAndServeTLS", "Serve"}, fn.Name())
}

// rejectArgs inspects the arguments of a serving call; a tracked router is allowed as a direct argument.
func (s *scope) rejectArgs(call *ast.CallExpr, routers map[types.Object]router) {
	for _, arg := range call.Args {
		if _, _, tracked := s.tracked(arg, routers); !tracked {
			s.rejectUse(arg, routers)
		}
	}
}
