package fiber

import (
	"go/ast"
	"go/token"
	"go/types"

	"tinfra.internal/discovery-go/internal/gosource"
)

// Helpers receive the Fiber context as a parameter. They are followed only when their body proves
// what they do with it; every other use of the context stays rejected.
type helperKind int

const (
	// effectHelper only writes headers or locals: transparent to the contract.
	effectHelper helperKind = iota
	// bodyHelper reads c.Body() and json.Unmarshals it into its destination parameter.
	bodyHelper
	// writerHelper ends in c.Status(...).JSON(...): its return is analysed as the handler's own.
	writerHelper
)

// maxHelperDepth bounds helper-to-helper forwarding, which also rejects recursion.
const maxHelperDepth = 3

type ctxHelper struct {
	kind  helperKind
	name  string
	owner *analyzer
	param types.Object
	ret   *ast.ReturnStmt
}

// helperArgs validates every call that receives the handler context directly and allows that use.
func (a *analyzer) helperArgs(call *ast.CallExpr, ctx types.Object, allowed map[token.Pos]bool) {
	for i, arg := range call.Args {
		if id, ok := arg.(*ast.Ident); ok && a.Object(id) == ctx {
			a.contextHelper(call, i, 0)
			allowed[id.Pos()] = true
		}
	}
}

// ctxArg returns the index of the argument that is the handler context, or -1.
func (a *analyzer) ctxArg(call *ast.CallExpr, ctx types.Object) int {
	for i, arg := range call.Args {
		if id, ok := arg.(*ast.Ident); ok && ctx != nil && a.Object(id) == ctx {
			return i
		}
	}
	return -1
}

// effectStmt reports whether stmt is a call to an effect-only helper, which the contract ignores.
func (a *analyzer) effectStmt(stmt ast.Stmt, ctx types.Object) bool {
	expr, ok := stmt.(*ast.ExprStmt)
	if !ok {
		return false
	}
	call, ok := expr.X.(*ast.CallExpr)
	if !ok {
		return false
	}
	i := a.ctxArg(call, ctx)
	return i >= 0 && a.contextHelper(call, i, 0).kind == effectHelper
}

// contextHelper classifies a same-module function called with the context as argument idx.
func (a *analyzer) contextHelper(call *ast.CallExpr, idx, depth int) ctxHelper {
	owner, fn := a.routeFunction(call)
	if owner == nil || fn.Body == nil {
		a.Fail(call, "HANDLER", "context passed to a function that is not a plain same-module function (method, interface, closure or other module)")
	}
	name := fn.Name.Name
	if depth >= maxHelperDepth {
		a.Fail(call, "HANDLER", "context helper "+name+" is nested too deeply or recursive")
	}
	if fn.Type.TypeParams != nil {
		a.Fail(call, "HANDLER", "context helper "+name+" is generic, which is unsupported")
	}
	sig := owner.TypesInfo.Defs[fn.Name].(*types.Func).Signature()
	if sig.Variadic() || idx >= sig.Params().Len() || !isFiberCtx(sig.Params().At(idx).Type()) {
		a.Fail(call, "HANDLER", "context helper "+name+" must take the context as a fiber.Ctx parameter")
	}
	return owner.classifyHelper(fn, sig, idx, depth)
}

func isFiberCtx(t types.Type) bool {
	named, ok := types.Unalias(t).(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == fiber && named.Obj().Name() == "Ctx"
}

// classifyHelper proves, from the body alone, how fn uses its context parameter.
func (a *analyzer) classifyHelper(fn *ast.FuncDecl, sig *types.Signature, idx, depth int) ctxHelper {
	name := fn.Name.Name
	fail := func(n ast.Node, msg string) { a.Fail(n, "HANDLER", "context helper "+name+": "+msg) }
	param := sig.Params().At(idx)
	out := ctxHelper{kind: effectHelper, name: name, owner: a, param: param}
	is := func(e ast.Expr) bool {
		id, ok := e.(*ast.Ident)
		return ok && a.Object(id) == param
	}
	allowed := map[token.Pos]bool{}
	var read bool
	var writer *ast.ReturnStmt
	if len(fn.Body.List) == 0 {
		fail(fn, "empty body")
	}
	if last, ok := fn.Body.List[len(fn.Body.List)-1].(*ast.ReturnStmt); ok && len(last.Results) == 1 {
		if call, ok := last.Results[0].(*ast.CallExpr); ok {
			if sel, ok := a.method(call, "JSON"); ok {
				recv := sel.X
				if status, ok := recv.(*ast.CallExpr); ok {
					if s, ok := a.method(status, "Status"); ok {
						recv = s.X
					}
				}
				if is(recv) {
					writer = last
					allowed[recv.Pos()] = true
				}
			}
		}
	}
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.FuncLit, *ast.GoStmt, *ast.DeferStmt:
			ast.Inspect(n, func(x ast.Node) bool {
				if id, ok := x.(*ast.Ident); ok && a.Object(id) == param {
					fail(id, "context captured by a closure, goroutine or defer")
				}
				return true
			})
			return false
		case *ast.CallExpr:
			if sel, ok := n.Fun.(*ast.SelectorExpr); ok && is(sel.X) && !allowed[sel.X.Pos()] {
				switch method := sel.Sel.Name; {
				case method == "Set" || method == "Append" || (method == "Locals" && len(n.Args) >= 2):
				case method == "Body" && len(n.Args) == 0:
					read = true
				default:
					fail(n, "unsupported context method "+method)
				}
				allowed[sel.X.Pos()] = true
			}
			for i, arg := range n.Args {
				if is(arg) {
					if a.contextHelper(n, i, depth+1).kind != effectHelper {
						fail(n, "forwards the context to a helper that is not effect-only")
					}
					allowed[arg.Pos()] = true
				}
			}
		}
		return true
	})
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok && a.Object(id) == param && !allowed[id.Pos()] {
			fail(id, "context cannot escape to an unsupported operation")
		}
		return true
	})
	switch {
	case writer != nil:
		if read {
			fail(fn, "both reads the request body and writes the response")
		}
		if sig.Results().Len() != 1 || !types.Identical(sig.Results().At(0).Type(), types.Universe.Lookup("error").Type()) {
			fail(fn, "response writers must return only error")
		}
		for _, stmt := range fn.Body.List[:len(fn.Body.List)-1] {
			if !a.effectStmt(stmt, param) {
				fail(stmt, "only effect-only helper calls may precede the response")
			}
		}
		out.kind, out.ret = writerHelper, writer
	case read:
		a.checkBodyHelper(fn, sig, idx, fail)
		out.kind = bodyHelper
	case sig.Results().Len() != 0:
		fail(fn, "effect-only helpers must not return values")
	}
	return out
}

// checkBodyHelper requires the destination to flow only into json.Unmarshal.
func (a *analyzer) checkBodyHelper(fn *ast.FuncDecl, sig *types.Signature, idx int, fail func(ast.Node, string)) {
	res := sig.Results()
	errType := types.Universe.Lookup("error").Type()
	shaped := res.Len() == 1 && types.Identical(res.At(0).Type(), errType) ||
		res.Len() == 2 && types.Identical(res.At(0).Type(), types.Typ[types.Bool]) && types.Identical(res.At(1).Type(), errType)
	if sig.Params().Len() != 2 || idx != 0 || !shaped {
		fail(fn, "body readers must have the form func(fiber.Ctx, any) error or (bool, error)")
	}
	if iface, ok := sig.Params().At(1).Type().Underlying().(*types.Interface); !ok || !iface.Empty() {
		fail(fn, "the body destination must be declared as any")
	}
	dst := sig.Params().At(1)
	allowed := map[token.Pos]bool{}
	decoded := false
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if call, ok := n.(*ast.CallExpr); ok && a.packageCall(call, "encoding/json", "Unmarshal") && len(call.Args) == 2 {
			if id, ok := call.Args[1].(*ast.Ident); ok && a.Object(id) == dst {
				allowed[id.Pos()] = true
				decoded = true
			}
		}
		return true
	})
	if !decoded {
		fail(fn, "the destination is never decoded with json.Unmarshal")
	}
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok && a.Object(id) == dst && !allowed[id.Pos()] {
			fail(id, "the destination is used outside json.Unmarshal")
		}
		return true
	})
}

// bindTarget validates the call of a request-body binding guard and returns the destination argument.
func (a *analyzer) bindTarget(g *ast.IfStmt, call *ast.CallExpr, assign *ast.AssignStmt, method string, s *handlerState) ast.Expr {
	if sel, ok := a.method(call, method); ok {
		if len(assign.Lhs) != 1 || len(call.Args) != 1 {
			a.Fail(g, "BODY", "expected Fiber Bind().JSON")
		}
		bind, ok := sel.X.(*ast.CallExpr)
		if !ok {
			a.Fail(g, "BODY", "expected Fiber Bind()")
		}
		bs, ok := a.method(bind, "Bind")
		if !ok || len(bind.Args) != 0 || !a.isContext(bs.X, s) {
			a.Fail(g, "BODY", "expected context Bind()")
		}
		return call.Args[0]
	}
	if method != "JSON" || len(call.Args) != 2 || !a.isContext(call.Args[0], s) {
		a.Fail(g, "BODY", "expected Bind().JSON or a request-body helper called with the context")
	}
	if h := a.contextHelper(call, 0, 0); h.kind != bodyHelper {
		a.Fail(g, "BODY", "context helper "+h.name+" does not read the request body")
	}
	if blank, ok := assign.Lhs[0].(*ast.Ident); len(assign.Lhs) == 2 && (!ok || blank.Name != "_") {
		a.Fail(g, "BODY", "the empty-body flag of a request-body helper is unsupported")
	}
	return call.Args[1]
}

// inlineWriter analyses a `return helper(c, ...)` as the response written by the helper.
func (a *analyzer) inlineWriter(call *ast.CallExpr, s *handlerState) (gosource.Response, bool) {
	i := a.ctxArg(call, s.ctx)
	if _, direct := a.method(call, "JSON"); direct || i < 0 {
		return gosource.Response{}, false
	}
	h := a.contextHelper(call, i, 0)
	if h.kind != writerHelper {
		a.Fail(call, "RESPONSE", "context helper "+h.name+" does not write a JSON response")
	}
	return h.owner.response(h.ret, &handlerState{ctx: h.param, responses: s.responses}), true
}
