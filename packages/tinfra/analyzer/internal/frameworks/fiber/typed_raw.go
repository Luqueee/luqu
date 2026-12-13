package fiber

import (
	"go/ast"
	"go/token"
	"go/types"
)

// rawScalar infiere escalares únicamente si se comprueban presencia, nulidad y error de Unmarshal; en otro caso falla.
func (a *analyzer) rawScalar(nodes []ast.Node, local types.Object, field *types.Var, ctx types.Object) any {
	for _, n := range nodes {
		outer, ok := n.(*ast.IfStmt)
		if !ok {
			continue
		}
		cond, ok := outer.Cond.(*ast.BinaryExpr)
		if !ok || cond.Op != token.GTR {
			continue
		}
		length, ok := cond.X.(*ast.CallExpr)
		if !ok || len(length.Args) != 1 || !a.fieldExpr(length.Args[0], local, field) {
			continue
		}
		id, ok := length.Fun.(*ast.Ident)
		if !ok || a.Object(id) != types.Universe.Lookup("len") {
			continue
		}
		zero := a.TypesInfo.Types[cond.Y].Value
		if zero == nil || zero.ExactString() != "0" {
			continue
		}
		for _, stmt := range outer.Body.List {
			guard, ok := stmt.(*ast.IfStmt)
			if !ok || len(guard.Body.List) == 0 {
				continue
			}
			ret, ok := guard.Body.List[len(guard.Body.List)-1].(*ast.ReturnStmt)
			if !ok || a.typedResponse(ret, ctx).Status < 400 {
				continue
			}
			or, ok := guard.Cond.(*ast.BinaryExpr)
			if !ok || or.Op != token.LOR {
				continue
			}
			if !a.rawNullCheck(or.X, local, field) {
				continue
			}
			compare, ok := or.Y.(*ast.BinaryExpr)
			if !ok || compare.Op != token.NEQ {
				continue
			}
			nilID, ok := compare.Y.(*ast.Ident)
			if !ok || nilID.Name != "nil" {
				continue
			}
			call, ok := compare.X.(*ast.CallExpr)
			if !ok || !a.packageCall(call, "encoding/json", "Unmarshal") || len(call.Args) != 2 || !a.fieldExpr(call.Args[0], local, field) {
				continue
			}
			dest, ok := call.Args[1].(*ast.UnaryExpr)
			if !ok || dest.Op != token.AND {
				continue
			}
			typ := a.TypesInfo.TypeOf(dest.X)
			if typ == nil {
				continue
			}
			b, ok := typ.Underlying().(*types.Basic)
			if !ok {
				continue
			}
			switch {
			case b.Info()&types.IsBoolean != 0:
				return map[string]any{"type": "boolean"}
			case b.Info()&types.IsInteger != 0:
				return map[string]any{"type": "integer"}
			case b.Info()&types.IsFloat != 0:
				return map[string]any{"type": "number"}
			}
		}
	}
	a.Fail(fieldNode(nodes, local, a), "BODY", "raw JSON field needs guarded non-null scalar Unmarshal")
	return nil
}

// fieldNode localiza la entrada para atribuir un diagnóstico cuando falta una prueba de campo.
func fieldNode(nodes []ast.Node, local types.Object, a *analyzer) ast.Node {
	for _, n := range nodes {
		if id, ok := n.(*ast.Ident); ok && a.Object(id) == local {
			return id
		}
	}
	return nodes[0]
}

// rawNullCheck reconoce la comparación explícita del JSON recortado con null.
func (a *analyzer) rawNullCheck(e ast.Expr, local types.Object, field *types.Var) bool {
	c, ok := e.(*ast.CallExpr)
	if !ok || !a.packageCall(c, "bytes", "Equal") || len(c.Args) != 2 {
		return false
	}
	trim, ok := c.Args[0].(*ast.CallExpr)
	if !ok || !a.packageCall(trim, "bytes", "TrimSpace") || len(trim.Args) != 1 || !a.fieldExpr(trim.Args[0], local, field) {
		return false
	}
	cast, ok := c.Args[1].(*ast.CallExpr)
	if !ok || len(cast.Args) != 1 {
		return false
	}
	t := a.TypesInfo.TypeOf(cast)
	slice, ok := t.Underlying().(*types.Slice)
	if !ok {
		return false
	}
	b, ok := slice.Elem().Underlying().(*types.Basic)
	if !ok || b.Kind() != types.Uint8 {
		return false
	}
	v := a.TypesInfo.Types[cast.Args[0]].Value
	return v != nil && v.ExactString() == "\"null\""
}
