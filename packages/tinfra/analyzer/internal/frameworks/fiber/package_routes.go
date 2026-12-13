package fiber

import (
	"go/ast"
	"go/types"

	"tinfra.internal/discovery-go/internal/gosource"
)

// routeFunction resuelve llamadas directas a funciones del mismo módulo.
func (a *analyzer) routeFunction(call *ast.CallExpr) (*analyzer, *ast.FuncDecl) {
	var id *ast.Ident
	switch fun := call.Fun.(type) {
	case *ast.Ident:
		id = fun
	case *ast.SelectorExpr:
		qualifier, ok := fun.X.(*ast.Ident)
		if !ok {
			return nil, nil
		}
		if _, ok := a.TypesInfo.Uses[qualifier].(*types.PkgName); !ok {
			return nil, nil
		}
		id = fun.Sel
	default:
		return nil, nil
	}
	fn, ok := a.TypesInfo.Uses[id].(*types.Func)
	if !ok || fn.Pkg() == nil || fn.Parent() != fn.Pkg().Scope() {
		return nil, nil
	}
	if fn.Pkg().Path() == a.PkgPath {
		if decl := a.funcs[fn]; decl != nil {
			return a, decl
		}
		return nil, nil
	}
	other := a.routePackage(fn.Pkg().Path())
	if other == nil {
		return nil, nil
	}
	decl := other.funcs[other.Types.Scope().Lookup(fn.Name())]
	if decl == nil {
		return nil, nil
	}
	return other, decl
}

func (a *analyzer) routePackage(path string) *analyzer {
	if cached, ok := a.packages[path]; ok {
		return cached
	}
	// Cache failures as well: package loading is deliberately lazy and once per path.
	a.packages[path] = nil
	p := gosource.ModulePackage(a.ctx, a.Root, a.Module, path)
	if p == nil {
		return nil
	}
	other := &analyzer{Package: &gosource.Package{Root: a.Root, Package: p}, ctx: a.ctx, funcs: map[types.Object]*ast.FuncDecl{}, packages: a.packages}
	for _, file := range p.Syntax {
		for _, decl := range file.Decls {
			if fn, ok := decl.(*ast.FuncDecl); ok {
				other.funcs[p.TypesInfo.Defs[fn.Name]] = fn
			}
		}
	}
	a.packages[path] = other
	return other
}
