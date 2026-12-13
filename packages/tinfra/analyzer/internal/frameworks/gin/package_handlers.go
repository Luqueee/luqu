package gin

import (
	"go/ast"
	"go/types"

	"tinfra.internal/discovery-go/internal/gosource"
)

func (a *analyzer) resolveDecl(expr ast.Expr) (*analyzer, *ast.FuncDecl) {
	var obj *types.Func
	switch e := expr.(type) {
	case *ast.Ident:
		obj, _ = a.Object(e).(*types.Func)
	case *ast.SelectorExpr:
		if selection := a.TypesInfo.Selections[e]; selection != nil {
			if selection.Kind() != types.MethodVal {
				return nil, nil
			}
			obj, _ = selection.Obj().(*types.Func)
		} else {
			obj, _ = a.TypesInfo.Uses[e.Sel].(*types.Func)
		}
	}
	if obj == nil || obj.Pkg() == nil {
		return nil, nil
	}
	owner := a
	if obj.Pkg().Path() != a.PkgPath {
		owner = a.handlerPackage(obj.Pkg().Path())
	}
	if owner == nil {
		return nil, nil
	}
	if decl := owner.funcs[obj]; decl != nil {
		return owner, decl
	}
	sig, ok := obj.Type().(*types.Signature)
	if !ok {
		return nil, nil
	}
	for candidate, decl := range owner.funcs {
		f, ok := candidate.(*types.Func)
		if !ok || f.Name() != obj.Name() {
			continue
		}
		fs, ok := f.Type().(*types.Signature)
		if !ok || (fs.Recv() == nil) != (sig.Recv() == nil) {
			continue
		}
		if fs.Recv() == nil || types.TypeString(fs.Recv().Type(), nil) == types.TypeString(sig.Recv().Type(), nil) {
			return owner, decl
		}
	}
	return nil, nil
}

// handlerPackage loads a same-module package once; failures are cached as nil.
func (a *analyzer) handlerPackage(path string) *analyzer {
	if cached, ok := a.packages[path]; ok {
		return cached
	}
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
