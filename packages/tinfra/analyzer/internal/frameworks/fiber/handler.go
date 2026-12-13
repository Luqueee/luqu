package fiber

import (
	"go/ast"
	"go/token"
	"go/types"
	"reflect"
	"sort"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

type field struct {
	name   string
	object *types.Var
}
type handlerState struct {
	ctx          types.Object
	local        types.Object
	bindingError types.Object
	fields       map[types.Object]field
	result       types.Object
	resultFields map[types.Object]field
	found        types.Object
	required     map[string]bool
	responses    []gosource.Response
	strings      map[types.Object]bool
}

func (a *analyzer) fields(n ast.Node, typ types.Type) map[types.Object]field {
	st, ok := typ.Underlying().(*types.Struct)
	if !ok {
		a.Fail(n, "BODY", "bound value must be a struct")
	}
	a.RejectCustomDecoder(n, typ)
	out := map[types.Object]field{}
	names := map[string]bool{}
	for i := range st.NumFields() {
		f := st.Field(i)
		if f.Embedded() {
			a.Fail(n, "BODY", "embedded fields are unsupported")
		}
		if !f.Exported() {
			continue
		}
		if !types.Identical(f.Type().Underlying(), types.Typ[types.String]) {
			a.Fail(n, "BODY", "only string fields are supported")
		}
		a.RejectCustomDecoder(n, f.Type())
		tag := reflect.StructTag(st.Tag(i)).Get("json")
		parts := strings.Split(tag, ",")
		if parts[0] == "-" {
			continue
		}
		for _, option := range parts[1:] {
			if option != "" && option != "omitempty" && option != "omitzero" {
				a.Fail(n, "BODY", "unsupported JSON tag option")
			}
		}
		name := parts[0]
		if name == "" {
			name = f.Name()
		}
		if names[name] {
			a.Fail(n, "BODY", "ambiguous JSON field name")
		}
		names[name] = true
		out[f] = field{name, f}
	}
	return out
}
func (a *analyzer) handler(fn *ast.FuncDecl) (gosource.Body, []gosource.Response) {
	if fn.Type.Params == nil || len(fn.Type.Params.List) != 1 || len(fn.Type.Params.List[0].Names) != 1 {
		a.Fail(fn, "HANDLER", "handler must have one named context parameter")
	}
	s := handlerState{ctx: a.Object(fn.Type.Params.List[0].Names[0]), required: map[string]bool{}, responses: []gosource.Response{}}
	stmts := fn.Body.List
	if len(stmts) < 3 {
		a.Fail(fn, "HANDLER", "expected declaration, binding and response")
	}
	decl, ok := stmts[0].(*ast.DeclStmt)
	if !ok {
		a.Fail(stmts[0], "BODY", "expected local struct declaration")
	}
	gen, ok := decl.Decl.(*ast.GenDecl)
	if !ok || gen.Tok != token.VAR || len(gen.Specs) != 1 {
		a.Fail(decl, "BODY", "expected one local struct declaration")
	}
	spec, ok := gen.Specs[0].(*ast.ValueSpec)
	if !ok || len(spec.Names) != 1 || len(spec.Values) != 0 {
		a.Fail(decl, "BODY", "expected uninitialized local struct")
	}
	s.local = a.Object(spec.Names[0])
	if bodyBinding(stmts[1]) {
		return a.boundEcho(fn, &s)
	}
	s.fields = a.fields(decl, s.local.Type())
	bind, ok := stmts[1].(*ast.IfStmt)
	if !ok {
		a.Fail(stmts[1], "BODY", "expected binding error guard")
	}
	at := a.binding(bind, &s, "JSON")
	for _, stmt := range stmts[2 : len(stmts)-1] {
		switch node := stmt.(type) {
		case *ast.IfStmt:
			if s.found != nil {
				a.lookupGuard(node, &s)
			} else {
				a.guard(node, &s)
			}
		case *ast.AssignStmt:
			a.lookup(node, &s)
		default:
			a.Fail(stmt, "HANDLER", "unsupported handler statement")
		}
	}
	if s.found != nil {
		a.Fail(fn, "HANDLER", "lookup requires a missing-result guard")
	}
	last, ok := stmts[len(stmts)-1].(*ast.ReturnStmt)
	if !ok {
		a.Fail(stmts[len(stmts)-1], "HANDLER", "expected final JSON return")
	}
	s.responses = append(s.responses, a.response(last, &s))
	properties := map[string]any{}
	required := []string{}
	for _, f := range s.fields {
		if s.required[f.name] {
			properties[f.name] = map[string]any{"type": "string", "minLength": 1}
			required = append(required, f.name)
		} else {
			properties[f.name] = map[string]any{"type": []string{"string", "null"}}
		}
	}
	sortStrings(required)
	schema := map[string]any{"type": "object", "properties": properties}
	if len(required) > 0 {
		schema["required"] = required
	}
	var bodySchema any = schema
	if len(required) == 0 {
		bodySchema = map[string]any{"anyOf": []any{schema, map[string]any{"type": "null"}}}
	}
	return gosource.Body{At: a.Loc(at), Schema: bodySchema}, s.responses
}
func (a *analyzer) binding(g *ast.IfStmt, s *handlerState, method string) ast.Node {
	if g.Else != nil {
		a.Fail(g, "BODY", "binding guard cannot have an else")
	}
	assign, ok := g.Init.(*ast.AssignStmt)
	if !ok || assign.Tok != token.DEFINE || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
		a.Fail(g, "BODY", "expected binding error assignment")
	}
	errID, ok := assign.Lhs[0].(*ast.Ident)
	if !ok {
		a.Fail(g, "BODY", "expected error variable")
	}
	if method == "Body" {
		s.bindingError = a.Object(errID)
	}
	cond, ok := g.Cond.(*ast.BinaryExpr)
	if !ok || cond.Op != token.NEQ {
		a.Fail(g, "BODY", "expected error != nil")
	}
	left, lok := cond.X.(*ast.Ident)
	right, rok := cond.Y.(*ast.Ident)
	if !lok || !rok || a.Object(left) != a.Object(errID) || right.Name != "nil" {
		a.Fail(g, "BODY", "expected error != nil")
	}
	call, ok := assign.Rhs[0].(*ast.CallExpr)
	if !ok {
		a.Fail(g, "BODY", "expected Bind().JSON")
	}
	sel, ok := a.method(call, method)
	if !ok || len(call.Args) != 1 {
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
	addr, ok := call.Args[0].(*ast.UnaryExpr)
	if !ok || addr.Op != token.AND {
		a.Fail(g, "BODY", "expected address of local body")
	}
	id, ok := addr.X.(*ast.Ident)
	if !ok || a.Object(id) != s.local {
		a.Fail(g, "BODY", "expected address of local body")
	}
	s.responses = append(s.responses, a.early(g, s))
	return call
}
func (a *analyzer) isContext(e ast.Expr, s *handlerState) bool {
	id, ok := e.(*ast.Ident)
	return ok && a.Object(id) == s.ctx
}
func (a *analyzer) early(g *ast.IfStmt, s *handlerState) gosource.Response {
	if len(g.Body.List) != 1 {
		a.Fail(g, "HANDLER", "guard must return one JSON response")
	}
	ret, ok := g.Body.List[0].(*ast.ReturnStmt)
	if !ok {
		a.Fail(g, "HANDLER", "guard must return JSON")
	}
	return a.response(ret, s)
}
func (a *analyzer) guard(g *ast.IfStmt, s *handlerState) {
	if g.Init != nil || g.Else != nil {
		a.Fail(g, "GUARD", "unsupported field guard")
	}
	cond, ok := g.Cond.(*ast.BinaryExpr)
	if !ok || cond.Op != token.EQL {
		a.Fail(g, "GUARD", "expected field == empty string")
	}
	sel, ok := cond.X.(*ast.SelectorExpr)
	if !ok {
		a.Fail(g, "GUARD", "expected bound field")
	}
	id, ok := sel.X.(*ast.Ident)
	if !ok || a.Object(id) != s.local {
		a.Fail(g, "GUARD", "expected bound field")
	}
	selection := a.TypesInfo.Selections[sel]
	if selection == nil {
		a.Fail(g, "GUARD", "unknown field")
	}
	f, ok := s.fields[selection.Obj()]
	if !ok {
		a.Fail(g, "GUARD", "field is not JSON-visible")
	}
	value, ok := gosource.Literal(cond.Y)
	if !ok || value != "" || s.required[f.name] {
		a.Fail(g, "GUARD", "expected unique empty-string guard")
	}
	r := a.early(g, s)
	if r.Status < 400 {
		a.Fail(g, "GUARD", "field guard must return an error status")
	}
	s.responses = append(s.responses, r)
	s.required[f.name] = true
}
func sortStrings(s []string) { sort.Strings(s) }
