// Package gin discovers HTTP operations from Gin route registrations.
package gin

import (
	"context"
	"fmt"
	"go/ast"
	"go/constant"
	"go/types"
	"path/filepath"
	"slices"

	"golang.org/x/tools/go/packages"

	"tinfra.internal/discovery-go/internal/gosource"
)

const ginPath = "github.com/gin-gonic/gin"

type analyzer struct {
	*gosource.Package
	funcs    map[types.Object]*ast.FuncDecl
	ctx      context.Context
	packages map[string]*analyzer
}

func fromGin(obj types.Object) bool {
	return obj != nil && obj.Pkg() != nil && obj.Pkg().Path() == ginPath
}

// function returns the name of the Gin package function that call invokes.
func (a *analyzer) function(call *ast.CallExpr) string {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return ""
	}
	fn, ok := a.TypesInfo.Uses[sel.Sel].(*types.Func)
	if !ok || !fromGin(fn) || fn.Type().(*types.Signature).Recv() != nil {
		return ""
	}
	return fn.Name()
}

// method returns the receiver expression and name of the Gin method that call invokes.
func (a *analyzer) method(call *ast.CallExpr) (ast.Expr, string) {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return nil, ""
	}
	selection := a.TypesInfo.Selections[sel]
	if selection == nil || selection.Kind() != types.MethodVal || !fromGin(selection.Obj()) {
		return nil, ""
	}
	return sel.X, sel.Sel.Name
}

// ginPointer reports whether t is a pointer to one of the named Gin types.
func ginPointer(t types.Type, names ...string) bool {
	ptr, ok := t.(*types.Pointer)
	if !ok {
		return false
	}
	named, ok := ptr.Elem().(*types.Named)
	return ok && fromGin(named.Obj()) && slices.Contains(names, named.Obj().Name())
}

// constString returns the value of a constant string expression.
func (a *analyzer) constString(e ast.Expr) (string, bool) {
	value := a.TypesInfo.Types[e].Value
	if value == nil || value.Kind() != constant.String {
		return "", false
	}
	return constant.StringVal(value), true
}

// Analyze discovers the selected Gin routes.
func Analyze(ctx context.Context, root string, selected []gosource.Selection) (report gosource.Report, err error) {
	frame := gosource.Frame{}
	defer frame.Recover(&err)
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return gosource.Report{}, err
	}
	p, err := gosource.Load(ctx, root, "Gin")
	if err != nil {
		return gosource.Report{}, err
	}
	a := &analyzer{Package: p, ctx: ctx, funcs: map[types.Object]*ast.FuncDecl{}, packages: map[string]*analyzer{}}
	for _, f := range p.Syntax {
		for _, d := range f.Decls {
			if fn, ok := d.(*ast.FuncDecl); ok {
				a.funcs[p.TypesInfo.Defs[fn.Name]] = fn
			}
		}
	}
	routes := a.routes(selected)
	report = gosource.Report{Version: 3, Operations: make([]gosource.Operation, 0, len(selected))}
	for _, selection := range selected {
		frame.Current = fmt.Sprintf("route %s %s", selection.Method, selection.Path)
		matches := routes[selection.Method+" "+selection.Path]
		if len(matches) != 1 {
			return gosource.Report{}, fmt.Errorf("route %s %s: expected one static route, found %d", selection.Method, selection.Path, len(matches))
		}
		report.Operations = append(report.Operations, a.operation(selection, matches[0]))
	}
	all := []*packages.Package{p.Package}
	for _, other := range a.packages {
		if other != nil {
			all = append(all, other.Package.Package)
		}
	}
	report.Sources, err = gosource.Sources(a.Root, all)
	return report, err
}

func (a *analyzer) operation(selection gosource.Selection, r route) gosource.Operation {
	owner, handler := a.resolve(r.handler)
	ev := owner.handler(handler, r.path, selection.Method, r.auth != nil)
	if r.auth != nil {
		ev.headers = append([]gosource.Header{{Name: "Authorization", At: a.Loc(r.auth), Required: true}}, ev.headers...)
	}
	params := []gosource.Param{}
	for _, name := range gosource.PathParams(r.path) {
		params = append(params, gosource.Param{Name: name, At: a.Loc(r.call.Args[0])})
	}
	return gosource.Operation{ID: selection.ID, Method: selection.Method, Path: r.path, Route: a.Loc(r.call), Params: params, Query: ev.query, Body: ev.body, Responses: ev.responses, Headers: ev.headers}
}
