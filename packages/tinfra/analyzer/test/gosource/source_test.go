package gosource_test

import (
	"context"
	"errors"
	"go/ast"
	"go/token"
	"go/types"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"golang.org/x/tools/txtar"

	"tinfra.internal/discovery-go/internal/gosource"
)

func fixture(t *testing.T, name string) string {
	t.Helper()
	archive, err := txtar.ParseFile(filepath.Join("testdata", name+".txtar"))
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	for _, file := range archive.Files {
		path := filepath.Join(dir, file.Name)
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, file.Data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestRoutes(t *testing.T) {
	for _, tc := range []struct {
		path  string
		valid bool
	}{{"/users/:id/", true}, {"/x/:id/:id", false}, {"relative", false}} {
		t.Run(tc.path, func(t *testing.T) {
			if got := gosource.ValidRoute(tc.path); got != tc.valid {
				t.Fatalf("got %v", got)
			}
		})
	}
	if !reflect.DeepEqual(gosource.PathParams("/users/:id/:name"), []string{"id", "name"}) || gosource.RouteKey("/Users/") != "/users" {
		t.Fatal("incorrect route helpers")
	}
	if value, ok := gosource.Literal(&ast.BasicLit{Kind: token.STRING, Value: `"hello"`}); !ok || value != "hello" {
		t.Fatal("incorrect literal")
	}
}

func TestLoad(t *testing.T) {
	for _, name := range []string{"nomodule", "nonmain"} {
		t.Run(name, func(t *testing.T) {
			_, err := gosource.Load(context.Background(), fixture(t, name), "Fiber")
			if err == nil {
				t.Fatal("expected load error")
			}
		})
	}
}

func TestSchema(t *testing.T) {
	p, err := gosource.Load(context.Background(), fixture(t, "main"), "Fiber")
	if err != nil {
		t.Fatal(err)
	}
	node := p.Syntax[0]
	for _, tc := range []struct{ name, code string }{{"Model", ""}, {"Custom", "SCHEMA"}, {"Recursive", "SCHEMA"}, {"RawAlias", "BODY"}, {"RawDefined", "SCHEMA"}, {"Bytes", "SCHEMA"}} {
		t.Run(tc.name, func(t *testing.T) {
			var err error
			var got any
			func() {
				frame := gosource.Frame{}
				defer frame.Recover(&err)
				got = p.TypedSchema(node, p.Types.Scope().Lookup(tc.name).Type(), false, map[types.Type]bool{})
			}()
			if tc.code != "" {
				var d *gosource.Diagnostic
				if !errors.As(err, &d) || d.Code != tc.code {
					t.Fatalf("unexpected diagnostic: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			schema := got.(map[string]any)
			props := schema["properties"].(map[string]any)
			if !reflect.DeepEqual(schema["required"], []string{"items", "name"}) || !reflect.DeepEqual(props["optional"], map[string]any{"anyOf": []any{map[string]any{"type": "integer"}, map[string]any{"type": "null"}}}) || !reflect.DeepEqual(props["items"], map[string]any{"anyOf": []any{map[string]any{"type": "array", "items": map[string]any{"type": "string"}}, map[string]any{"type": "null"}}}) {
				t.Fatalf("unexpected schema: %#v", got)
			}
		})
	}
}

func TestSchemaFields(t *testing.T) {
	p, err := gosource.Load(context.Background(), fixture(t, "main"), "Fiber")
	if err != nil {
		t.Fatal(err)
	}
	visited := map[string]int{}
	refine := func(_ ast.Node, tag reflect.StructTag, _ types.Type, schema any) (any, bool) {
		visited[tag.Get("json")]++
		return schema, tag.Get("refine") != ""
	}
	got := p.TypedSchemaFields(p.Syntax[0], p.Types.Scope().Lookup("Outer").Type(), true, map[types.Type]bool{}, refine).(map[string]any)
	// The refiner decides requiredness, applies through pointers, and skips slice elements.
	if want := map[string]int{"direct": 1, "pointer": 1, "list": 1, "tag": 2}; !reflect.DeepEqual(visited, want) {
		t.Fatalf("visited %v, want %v", visited, want)
	}
	if got["required"] != nil {
		t.Fatalf("outer fields must not be required: %v", got["required"])
	}
	props := got["properties"].(map[string]any)
	direct := props["direct"].(map[string]any)
	pointer := props["pointer"].(map[string]any)["anyOf"].([]any)[0].(map[string]any)
	if !reflect.DeepEqual(direct["required"], []string{"tag"}) || !reflect.DeepEqual(pointer["required"], []string{"tag"}) {
		t.Fatalf("refined fields: %#v %#v", direct, pointer)
	}
	list := props["list"].(map[string]any)["anyOf"].([]any)[0].(map[string]any)["items"].(map[string]any)
	if list["required"] != nil {
		t.Fatalf("slice elements must not be refined: %#v", list)
	}
}

func TestModulePackage(t *testing.T) {
	root := fixture(t, "modules")
	p, err := gosource.Load(context.Background(), root, "Fiber")
	if err != nil {
		t.Fatalf("main package did not load: %v", err)
	}
	for _, tc := range []struct {
		name, path string
		loaded     bool
	}{
		{"same module", "example.test/app/sub", true},
		{"own main package", "example.test/app", false},
		{"standard library", "fmt", false},
		{"other module", "example.test/nested", false},
		{"missing package", "example.test/app/missing", false},
		{"does not type-check", "example.test/app/broken", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := gosource.ModulePackage(context.Background(), p.Root, p.Module, tc.path)
			if (got != nil) != tc.loaded {
				t.Fatalf("ModulePackage(%q) loaded = %v, want %v", tc.path, got != nil, tc.loaded)
			}
			if got != nil && (got.TypesInfo == nil || len(got.Syntax) == 0) {
				t.Fatal("loaded package lacks syntax or types")
			}
		})
	}
}

func TestDiagnostic(t *testing.T) {
	p, err := gosource.Load(context.Background(), fixture(t, "main"), "Fiber")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name    string
		outside bool
	}{{"label", false}, {"outside", true}} {
		t.Run(tc.name, func(t *testing.T) {
			var result error
			func() {
				frame := gosource.Frame{Current: "route GET /x"}
				defer frame.Recover(&result)
				if tc.outside {
					copy := *p
					copy.Root = t.TempDir()
					copy.Loc(p.Syntax[0])
				} else {
					p.Fail(p.Syntax[0], "TEST", "example")
				}
			}()
			var d *gosource.Diagnostic
			code := "TEST"
			if tc.outside {
				code = "SOURCE"
			}
			if !errors.As(result, &d) || d.Code != code || !strings.HasPrefix(result.Error(), "route GET /x: ") {
				t.Fatalf("unexpected diagnostic: %v", result)
			}
		})
	}
	t.Run("other panic", func(t *testing.T) {
		defer func() {
			if r := recover(); r != "other" {
				t.Fatalf("unexpected panic: %v", r)
			}
		}()
		var err error
		frame := gosource.Frame{}
		defer frame.Recover(&err)
		panic("other")
	})
}
