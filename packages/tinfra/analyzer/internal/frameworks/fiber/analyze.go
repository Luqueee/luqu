package fiber

import (
	"context"
	"fmt"
	"go/ast"
	"go/types"
	"path/filepath"

	"tinfra.internal/discovery-go/internal/gosource"

	"golang.org/x/tools/go/packages"
)

const fiber = "github.com/gofiber/fiber/v3"

type analyzer struct {
	*gosource.Package
	ctx      context.Context
	funcs    map[types.Object]*ast.FuncDecl
	packages map[string]*analyzer
}

func (a *analyzer) method(call *ast.CallExpr, name string) (*ast.SelectorExpr, bool) {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || sel.Sel.Name != name {
		return nil, false
	}
	selection := a.TypesInfo.Selections[sel]
	if selection == nil || selection.Obj().Pkg() == nil || selection.Obj().Pkg().Path() != fiber {
		return nil, false
	}
	return sel, true
}

// Analyze discovers the selected Fiber routes.
func Analyze(ctx context.Context, root string, selected []gosource.Selection) (report gosource.Report, err error) {
	frame := gosource.Frame{}
	defer frame.Recover(&err)
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return gosource.Report{}, err
	}
	p, err := gosource.Load(ctx, root, "Fiber")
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
		method := selection.Method
		if method == "" {
			method = "POST"
		}
		frame.Current = fmt.Sprintf("route %s %s", method, selection.Path)
		matches := routes[method+" "+gosource.RouteKey(selection.Path)]
		if len(matches) != 1 {
			return gosource.Report{}, fmt.Errorf("route %s %s: expected one static route, found %d", method, selection.Path, len(matches))
		}
		r := matches[0]
		owner := r.owner
		params := []gosource.Param{}
		for _, name := range gosource.PathParams(r.path) {
			params = append(params, gosource.Param{Name: name, At: r.routeOwner.Loc(r.call.Args[0])})
		}
		fn, query, extraResponses := owner.request(r.handler, r.path, method)
		responses := extraResponses
		var b *gosource.Body
		if method != "GET" && method != "DELETE" {
			var analyzed []gosource.Response
			var value gosource.Body
			if fn.Recv != nil {
				value, analyzed = owner.typedJSONHandler(fn, fn)
			} else {
				value, analyzed = owner.handler(fn)
			}
			responses = append(responses, analyzed...)
			b = &value
		}
		report.Operations = append(report.Operations, gosource.Operation{ID: selection.ID, Method: method, Path: r.path, Route: r.routeOwner.Loc(r.call), Params: params, Query: query, Body: b, Responses: responses, Headers: r.headers})
	}
	all := []*packages.Package{a.Package.Package}
	for _, other := range a.packages {
		if other != nil && other != a {
			all = append(all, other.Package.Package)
		}
	}
	report.Sources, err = gosource.Sources(a.Root, all)
	return report, err
}
