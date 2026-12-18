package fiber

import (
	"encoding/json"
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"reflect"
	"regexp"
	"strings"

	"tinfra.internal/discovery-go/internal/gosource"
)

// typedJSONHandler infiere JSON tipado solo con decodificación y respuestas reconocibles; rechaza efectos ambiguos sobre el contexto.
func (a *analyzer) typedJSONHandler(fn *ast.FuncDecl, at ast.Node) (gosource.Body, []gosource.Response) {
	if fn.Type.Params == nil || len(fn.Type.Params.List) != 1 || len(fn.Type.Params.List[0].Names) != 1 {
		a.Fail(fn, "HANDLER", "expected named Fiber context")
	}
	ctx := a.Object(fn.Type.Params.List[0].Names[0])
	var local types.Object
	var decode *ast.CallExpr
	assignments := map[types.Object]ast.Expr{}
	var nodes []ast.Node
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if closure, ok := n.(*ast.FuncLit); ok {
			ast.Inspect(closure.Body, func(x ast.Node) bool {
				if id, ok := x.(*ast.Ident); ok && a.Object(id) == ctx {
					a.Fail(id, "HANDLER", "context captured by closure")
				}
				return true
			})
			return false
		}
		if n == nil {
			return true
		}
		nodes = append(nodes, n)
		return true
	})
	for _, stmt := range fn.Body.List {
		if s, ok := stmt.(*ast.AssignStmt); ok && len(s.Lhs) == 1 && len(s.Rhs) == 1 {
			if id, ok := s.Lhs[0].(*ast.Ident); ok {
				obj := a.Object(id)
				if _, exists := assignments[obj]; exists {
					a.Fail(s, "BODY", "reassigned decoder source is unsupported")
				}
				assignments[obj] = s.Rhs[0]
			}
		}
	}
	contextUses := map[token.Pos]bool{}
	for _, n := range nodes {
		if call, ok := n.(*ast.CallExpr); ok {
			a.helperArgs(call, ctx, contextUses)
		}
		if s, ok := n.(*ast.SelectorExpr); ok {
			if id, ok := s.X.(*ast.Ident); ok && a.Object(id) == ctx {
				contextUses[id.Pos()] = true
			}
		}
	}
	for _, n := range nodes {
		if id, ok := n.(*ast.Ident); ok && a.Object(id) == ctx && !contextUses[id.Pos()] {
			a.Fail(id, "HANDLER", "context cannot escape to an unsupported operation")
		}
	}
	for _, n := range nodes {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			continue
		}
		sel, ok := call.Fun.(*ast.SelectorExpr)
		if !ok || sel.Sel.Name != "Decode" || len(call.Args) != 1 {
			continue
		}
		recv, ok := sel.X.(*ast.Ident)
		if !ok {
			continue
		}
		init, ok := assignments[a.Object(recv)].(*ast.CallExpr)
		if !ok || !a.packageCall(init, "encoding/json", "NewDecoder") || len(init.Args) != 1 {
			continue
		}
		reader, ok := init.Args[0].(*ast.CallExpr)
		if !ok || !a.packageCall(reader, "bytes", "NewReader") || len(reader.Args) != 1 {
			a.Fail(call, "BODY", "decoder must read Fiber request body")
		}
		tracked := map[types.Object]bool{a.Object(recv): true}
		if id, ok := reader.Args[0].(*ast.Ident); ok {
			tracked[a.Object(id)] = true
		}
		for _, x := range nodes {
			if s, ok := x.(*ast.AssignStmt); ok {
				for _, lhs := range s.Lhs {
					if id, ok := lhs.(*ast.Ident); ok && tracked[a.Object(id)] && s.Tok != token.DEFINE {
						a.Fail(s, "BODY", "decoder source reassignment is unsupported")
					}
				}
			}
		}
		source := reader.Args[0]
		if id, ok := source.(*ast.Ident); ok {
			source = assignments[a.Object(id)]
		}
		sourceCall, ok := source.(*ast.CallExpr)
		if !ok {
			a.Fail(call, "BODY", "decoder must read Fiber request body")
		}
		bodySel, ok := a.method(sourceCall, "Body")
		if !ok || !a.typedContext(bodySel.X, ctx) {
			a.Fail(call, "BODY", "decoder must read Fiber request body")
		}
		addr, ok := call.Args[0].(*ast.UnaryExpr)
		if !ok || addr.Op != token.AND {
			continue
		}
		id, ok := addr.X.(*ast.Ident)
		if !ok {
			continue
		}
		if decode != nil {
			a.Fail(call, "BODY", "multiple typed decoders unsupported")
		}
		local = a.Object(id)
		decode = call
		strict := false
		for _, x := range fn.Body.List {
			stmt, ok := x.(*ast.ExprStmt)
			if !ok {
				continue
			}
			c, ok := stmt.X.(*ast.CallExpr)
			if !ok {
				continue
			}
			s, ok := c.Fun.(*ast.SelectorExpr)
			if ok && s.Sel.Name == "DisallowUnknownFields" && c.Pos() < call.Pos() {
				if r, ok := s.X.(*ast.Ident); ok && a.Object(r) == a.Object(recv) {
					strict = true
				}
			}
		}
		if !strict {
			a.Fail(call, "BODY", "decoder must reject unknown fields at top level")
		}
		guarded := false
		for _, x := range fn.Body.List {
			g, ok := x.(*ast.IfStmt)
			if !ok || g.Init == nil || call.Pos() < g.Init.Pos() || call.End() > g.Init.End() || len(g.Body.List) == 0 {
				continue
			}
			assign, ok := g.Init.(*ast.AssignStmt)
			if !ok || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 || assign.Rhs[0] != call {
				continue
			}
			id, ok := assign.Lhs[0].(*ast.Ident)
			if !ok {
				continue
			}
			cond, ok := g.Cond.(*ast.BinaryExpr)
			if !ok || cond.Op != token.NEQ {
				continue
			}
			left, lok := cond.X.(*ast.Ident)
			right, rok := cond.Y.(*ast.Ident)
			if !lok || !rok || a.Object(left) != a.Object(id) || right.Name != "nil" {
				continue
			}
			if ret, ok := g.Body.List[len(g.Body.List)-1].(*ast.ReturnStmt); ok && a.typedResponse(ret, ctx).Status >= 400 {
				guarded = true
			}
		}
		if !guarded {
			a.Fail(call, "BODY", "typed decode must have an error guard returning JSON")
		}
	}
	if decode == nil || local == nil {
		a.Fail(at, "BODY", "expected typed JSON decoder of request body")
	}
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if closure, ok := n.(*ast.FuncLit); ok {
			ast.Inspect(closure.Body, func(x ast.Node) bool {
				if id, ok := x.(*ast.Ident); ok && a.Object(id) == local {
					a.Fail(id, "BODY", "decoded input captured by closure")
				}
				return true
			})
			return false
		}
		return true
	})
	guards := []ast.Node{}
	for _, stmt := range fn.Body.List {
		if stmt.Pos() > decode.Pos() {
			guards = append(guards, stmt)
		}
	}
	for _, n := range nodes {
		if assign, ok := n.(*ast.AssignStmt); ok && assign.Pos() > decode.Pos() {
			for _, lhs := range assign.Lhs {
				if id, ok := lhs.(*ast.Ident); ok && a.Object(id) == local {
					a.Fail(lhs, "BODY", "decoded input is reassigned")
				}
				if sel, ok := lhs.(*ast.SelectorExpr); ok {
					if id, ok := sel.X.(*ast.Ident); ok && a.Object(id) == local {
						a.Fail(lhs, "BODY", "decoded field is reassigned")
					}
				}
			}
		}
	}
	st, ok := local.Type().Underlying().(*types.Struct)
	if !ok {
		a.Fail(decode, "BODY", "decoded value must be a struct")
	}
	a.RejectCustomDecoder(decode, local.Type())
	props := map[string]any{}
	required := []string{}
	for i := range st.NumFields() {
		f := st.Field(i)
		if !f.Exported() {
			continue
		}
		if f.Embedded() {
			a.Fail(decode, "BODY", "embedded fields unsupported")
		}
		parts := strings.Split(reflect.StructTag(st.Tag(i)).Get("json"), ",")
		if parts[0] == "-" {
			continue
		}
		name := parts[0]
		if name == "" {
			name = f.Name()
		}
		if _, ok := props[name]; ok {
			a.Fail(decode, "BODY", "ambiguous JSON field")
		}
		for _, opt := range parts[1:] {
			if opt != "" && opt != "omitempty" {
				a.Fail(decode, "BODY", "unsupported JSON tag option")
			}
		}
		if gosource.IsRawJSON(f.Type()) {
			props[name] = a.rawScalar(guards, local, f, ctx)
			continue
		}
		schema := a.TypedSchema(decode, f.Type(), true, map[types.Type]bool{})
		if a.nonemptyGuard(guards, local, f, ctx) {
			schema.(map[string]any)["minLength"] = 1
			required = append(required, name)
		} else {
			schema = map[string]any{"anyOf": []any{schema, map[string]any{"type": "null"}}}
		}
		props[name] = schema
	}
	sortStrings(required)
	schema := map[string]any{"type": "object", "properties": props, "additionalProperties": false}
	if len(required) > 0 {
		schema["required"] = required
	}
	responses := []gosource.Response{}
	for _, n := range nodes {
		if ret, ok := n.(*ast.ReturnStmt); ok {
			r := a.typedResponse(ret, ctx)
			found := false
			for _, prev := range responses {
				if prev.Status == r.Status {
					x, _ := json.Marshal(prev.Schema)
					y, _ := json.Marshal(r.Schema)
					if string(x) != string(y) {
						a.Fail(ret, "RESPONSE", "same status has incompatible JSON shapes")
					}
					found = true
					break
				}
			}
			if !found {
				responses = append(responses, r)
			}
		}
		if c, ok := n.(*ast.CallExpr); ok {
			if s, ok := c.Fun.(*ast.SelectorExpr); ok && a.typedContext(s.X, ctx) {
				switch s.Sel.Name {
				case "Status", "JSON":
					if !a.partOfReturn(c, nodes) {
						a.Fail(c, "RESPONSE", "context status or JSON outside a return is unsupported")
					}
				case "Locals", "Get", "Body", "Context", "Query", "Params":
				default:
					a.Fail(c, "HANDLER", "unsupported context method "+s.Sel.Name)
				}
			}
		}
	}
	if len(responses) == 0 {
		a.Fail(fn, "RESPONSE", "handler has no JSON returns")
	}
	return gosource.Body{At: a.Loc(decode), Schema: schema}, responses
}

// typedContext identifica el contexto por su objeto tipado, sin aceptar alias.
func (a *analyzer) typedContext(e ast.Expr, ctx types.Object) bool {
	id, ok := e.(*ast.Ident)
	return ok && a.Object(id) == ctx
}

// packageCall reconoce funciones por su paquete resuelto, no por el nombre del import.
func (a *analyzer) packageCall(c *ast.CallExpr, pkg, name string) bool {
	s, ok := c.Fun.(*ast.SelectorExpr)
	if !ok || s.Sel.Name != name {
		return false
	}
	obj := a.Object(s.Sel)
	return obj != nil && obj.Pkg() != nil && obj.Pkg().Path() == pkg
}

// partOfReturn limita las escrituras de respuesta a una expresión de retorno.
func (a *analyzer) partOfReturn(c *ast.CallExpr, nodes []ast.Node) bool {
	for _, n := range nodes {
		r, ok := n.(*ast.ReturnStmt)
		if ok && c.Pos() >= r.Pos() && c.End() <= r.End() {
			return true
		}
	}
	return false
}

// typedResponse acepta estructuras JSON y estados constantes; rechaza receptores o formatos desconocidos.
func (a *analyzer) typedResponse(ret *ast.ReturnStmt, ctx types.Object) gosource.Response {
	if len(ret.Results) != 1 {
		a.Fail(ret, "RESPONSE", "expected JSON return")
	}
	c, ok := ret.Results[0].(*ast.CallExpr)
	if !ok {
		a.Fail(ret, "RESPONSE", "expected JSON return")
	}
	sel, ok := a.method(c, "JSON")
	if !ok || len(c.Args) != 1 {
		a.Fail(ret, "RESPONSE", "expected Fiber JSON return")
	}
	status := 200
	if !a.typedContext(sel.X, ctx) {
		sc, ok := sel.X.(*ast.CallExpr)
		if !ok {
			a.Fail(ret, "RESPONSE", "unsupported JSON receiver")
		}
		ss, ok := a.method(sc, "Status")
		if !ok || !a.typedContext(ss.X, ctx) || len(sc.Args) != 1 {
			a.Fail(ret, "RESPONSE", "unsupported status receiver")
		}
		v := a.TypesInfo.Types[sc.Args[0]].Value
		if v == nil || v.Kind() != constant.Int {
			a.Fail(sc, "RESPONSE", "status must be constant")
		}
		x, ok := constant.Int64Val(v)
		if !ok || x < 100 || x > 599 {
			a.Fail(sc, "RESPONSE", "invalid status")
		}
		status = int(x)
	}
	lit, ok := c.Args[0].(*ast.CompositeLit)
	if !ok {
		a.Fail(c, "RESPONSE", "expected typed struct literal")
	}
	t := a.TypesInfo.TypeOf(lit)
	if t == nil {
		a.Fail(lit, "RESPONSE", "unknown response type")
	}
	if _, ok := t.Underlying().(*types.Struct); !ok {
		a.Fail(lit, "RESPONSE", "expected typed struct literal")
	}
	return gosource.Response{Status: status, At: a.Loc(c), Schema: a.TypedSchema(lit, t, false, map[types.Type]bool{})}
}

// fieldExpr comprueba la identidad tipada del campo de la entrada local.
func (a *analyzer) fieldExpr(e ast.Expr, local types.Object, f *types.Var) bool {
	s, ok := e.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	id, ok := s.X.(*ast.Ident)
	if !ok || a.Object(id) != local {
		return false
	}
	sel := a.TypesInfo.Selections[s]
	return sel != nil && sel.Obj() == f
}

// nonemptyGuard solo demuestra longitud positiva con una expresión regular constante que no acepta vacío.
func (a *analyzer) nonemptyGuard(nodes []ast.Node, local types.Object, f *types.Var, ctx types.Object) bool {
	for _, n := range nodes {
		g, ok := n.(*ast.IfStmt)
		if !ok {
			continue
		}
		u, ok := g.Cond.(*ast.UnaryExpr)
		if !ok || u.Op != token.NOT {
			continue
		}
		c, ok := u.X.(*ast.CallExpr)
		if !ok || len(c.Args) != 1 || !a.fieldExpr(c.Args[0], local, f) {
			continue
		}
		s, ok := c.Fun.(*ast.SelectorExpr)
		if !ok || s.Sel.Name != "MatchString" {
			continue
		}
		id, ok := s.X.(*ast.Ident)
		if !ok {
			continue
		}
		obj := a.Object(id)
		for _, file := range a.Syntax {
			for _, d := range file.Decls {
				gen, ok := d.(*ast.GenDecl)
				if !ok {
					continue
				}
				for _, sp := range gen.Specs {
					v, ok := sp.(*ast.ValueSpec)
					if !ok || len(v.Names) != 1 || len(v.Values) != 1 || a.Object(v.Names[0]) != obj {
						continue
					}
					init, ok := v.Values[0].(*ast.CallExpr)
					if !ok || !a.packageCall(init, "regexp", "MustCompile") || len(init.Args) != 1 {
						continue
					}
					value := a.TypesInfo.Types[init.Args[0]].Value
					if value == nil || value.Kind() != constant.String {
						continue
					}
					re, err := regexp.Compile(constant.StringVal(value))
					if err == nil && !re.MatchString("") && len(g.Body.List) > 0 {
						if ret, ok := g.Body.List[len(g.Body.List)-1].(*ast.ReturnStmt); ok && a.typedResponse(ret, ctx).Status >= 400 {
							return true
						}
					}
				}
			}
		}
	}
	return false
}
