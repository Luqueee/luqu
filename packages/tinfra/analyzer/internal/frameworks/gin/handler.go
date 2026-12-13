package gin

import (
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

type function struct {
	typ  *ast.FuncType
	body *ast.BlockStmt
	node ast.Node
}

type evidence struct {
	query     []gosource.Header
	headers   []gosource.Header
	body      *gosource.Body
	responses []gosource.Response
}

// reader collects the evidence a handler proves through its *gin.Context.
type reader struct {
	*analyzer
	ctx      types.Object
	method   string
	declared map[string]bool
	signedIn bool // gin.BasicAuth guards the route
	seen     map[string]bool
	accepted map[*ast.Ident]bool
	ev       evidence
}

// resolve returns the handler body and the analyzer for its declaring package.
func (a *analyzer) resolve(expr ast.Expr) (*analyzer, function) {
	if lit, ok := ast.Unparen(expr).(*ast.FuncLit); ok {
		return a, function{lit.Type, lit.Body, lit}
	}
	owner, fn := a.resolveDecl(ast.Unparen(expr))
	if fn == nil || fn.Body == nil {
		a.Fail(expr, "ROUTE", "handler must be a function literal or a function or method declared in the module")
	}
	return owner, function{fn.Type, fn.Body, fn}
}

func (a *analyzer) handler(h function, path, method string, auth bool) evidence {
	r := &reader{analyzer: a, method: method, signedIn: auth, declared: map[string]bool{}, seen: map[string]bool{}, accepted: map[*ast.Ident]bool{}}
	for _, name := range gosource.PathParams(path) {
		r.declared[name] = true
	}
	r.ctx = r.contextParam(h)
	if auth {
		r.seen["h:authorization"] = true
	}
	ast.Inspect(h.body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.FuncLit:
			return false
		case *ast.CallExpr:
			r.call(n)
		}
		return true
	})
	r.rejectEscapes(h.body)
	return r.finish(h)
}

func (r *reader) contextParam(h function) types.Object {
	params := h.typ.Params
	if params == nil || len(params.List) != 1 || len(params.List[0].Names) != 1 || params.List[0].Names[0].Name == "_" {
		r.Fail(h.node, "HANDLER", "handler must have one named *gin.Context parameter")
	}
	if !ginPointer(r.TypesInfo.TypeOf(params.List[0].Type), "Context") {
		r.Fail(h.node, "HANDLER", "handler parameter must be *gin.Context")
	}
	return r.Object(params.List[0].Names[0])
}

// contextCall identifies calls made on the handler context, including c.Params.ByName.
func (r *reader) contextCall(call *ast.CallExpr) (string, *ast.Ident) {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return "", nil
	}
	if id, ok := sel.X.(*ast.Ident); ok && r.Object(id) == r.ctx {
		return sel.Sel.Name, id
	}
	if inner, ok := sel.X.(*ast.SelectorExpr); ok && sel.Sel.Name == "ByName" && inner.Sel.Name == "Params" {
		if id, ok := inner.X.(*ast.Ident); ok && r.Object(id) == r.ctx {
			return "Params.ByName", id
		}
	}
	return "", nil
}

func (r *reader) call(call *ast.CallExpr) {
	name, id := r.contextCall(call)
	if id == nil {
		return
	}
	r.accepted[id] = true
	switch name {
	case "Param", "Params.ByName":
		r.param(call)
	case "Query", "DefaultQuery", "GetQuery":
		r.query(call)
	case "GetHeader":
		if value, ok := r.constString(call.Args[0]); ok {
			r.header(value, call, false)
		} else {
			r.Fail(call, "PARAMETER", "header name must be a constant string")
		}
	case "MustGet":
		r.authUser(call)
	case "ShouldBindJSON", "BindJSON", "Bind":
		r.bind(call)
	case "JSON", "IndentedJSON", "PureJSON", "AbortWithStatusJSON":
		r.respond(call)
	default:
		r.Fail(call, "HANDLER", "unsupported context method "+name)
	}
}

// authUser accepts c.MustGet(gin.AuthUserKey), the user name that gin.BasicAuth stores.
func (r *reader) authUser(call *ast.CallExpr) {
	var obj types.Object
	switch e := call.Args[0].(type) {
	case *ast.SelectorExpr:
		obj = r.TypesInfo.Uses[e.Sel]
	case *ast.Ident:
		obj = r.Object(e)
	}
	if key, ok := obj.(*types.Const); !r.signedIn || !ok || !fromGin(key) || key.Name() != "AuthUserKey" {
		r.Fail(call, "HANDLER", "MustGet is supported only for gin.AuthUserKey on a gin.BasicAuth route")
	}
}

func (r *reader) key(call *ast.CallExpr) string {
	name, ok := r.constString(call.Args[0])
	if !ok {
		r.Fail(call, "PARAMETER", "parameter key must be a constant string")
	}
	return name
}

func (r *reader) param(call *ast.CallExpr) {
	if name := r.key(call); !r.declared[name] {
		r.Fail(call, "PARAMETER", "unknown path parameter "+name)
	}
}

// query reads are optional: a read does not prove that absence is rejected.
func (r *reader) query(call *ast.CallExpr) {
	name := r.key(call)
	if !r.seen["q:"+name] {
		r.seen["q:"+name] = true
		r.ev.query = append(r.ev.query, gosource.Header{Name: name, At: r.Loc(call)})
	}
}

func (r *reader) header(name string, at ast.Node, required bool) {
	key := "h:" + strings.ToLower(name)
	if !r.seen[key] {
		r.seen[key] = true
		r.ev.headers = append(r.ev.headers, gosource.Header{Name: name, At: r.Loc(at), Required: required})
	}
}

func (r *reader) bind(call *ast.CallExpr) {
	if r.method == "GET" || r.method == "DELETE" {
		r.Fail(call, "BODY", "request body is unsupported for "+r.method)
	}
	if r.ev.body != nil {
		r.Fail(call, "BODY", "multiple body bindings are unsupported")
	}
	addr, ok := call.Args[0].(*ast.UnaryExpr)
	if !ok || addr.Op != token.AND {
		r.Fail(call, "BODY", "expected address of a local body variable")
	}
	id, ok := addr.X.(*ast.Ident)
	if !ok {
		r.Fail(call, "BODY", "expected address of a local body variable")
	}
	typ := r.Object(id).Type()
	if _, ok := typ.Underlying().(*types.Struct); !ok {
		r.Fail(call, "BODY", "bound value must be a struct")
	}
	r.ev.body = &gosource.Body{At: r.Loc(call), Schema: r.bodySchema(call, typ)}
}

// rejectEscapes fails when the context is used other than through an accepted call.
func (r *reader) rejectEscapes(body *ast.BlockStmt) {
	ast.Inspect(body, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok && r.Object(id) == r.ctx && !r.accepted[id] {
			r.Fail(id, "HANDLER", "context cannot escape to an unsupported operation")
		}
		return true
	})
}

func (r *reader) finish(h function) evidence {
	if r.method != "GET" && r.method != "DELETE" && r.ev.body == nil {
		r.Fail(h.node, "BODY", "handler must bind a JSON request body")
	}
	if len(r.ev.responses) == 0 {
		r.Fail(h.node, "RESPONSE", "handler has no JSON response")
	}
	r.ev.responses = mergeResponses(r.ev.responses)
	return r.ev
}
