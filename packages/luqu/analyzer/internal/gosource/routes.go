package gosource

import (
	"go/ast"
	"go/token"
	"regexp"
	"strconv"
	"strings"
)

var staticPath = regexp.MustCompile(`^/([A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/?)?$`)
var routeSegment = regexp.MustCompile(`^([A-Za-z0-9_-]+|:[A-Za-z_][A-Za-z0-9_]*)$`)

// StaticRoute reports whether path consists only of static segments.
func StaticRoute(path string) bool { return staticPath.MatchString(path) }

// PathParams extracts parameter names from a route.
func PathParams(path string) []string {
	var names []string
	for _, part := range strings.Split(path, "/") {
		if strings.HasPrefix(part, ":") {
			names = append(names, part[1:])
		}
	}
	return names
}

// ValidRoute reports whether a route has supported segments.
func ValidRoute(path string) bool {
	if !strings.HasPrefix(path, "/") {
		return false
	}
	seen := map[string]bool{}
	parts := strings.Split(strings.TrimSuffix(path, "/"), "/")
	for _, part := range parts[1:] {
		if !routeSegment.MatchString(part) {
			return false
		}
		if strings.HasPrefix(part, ":") {
			if seen[part] {
				return false
			}
			seen[part] = true
		}
	}
	return true
}

// RouteKey returns the case-insensitive route matching key.
func RouteKey(path string) string { return strings.ToLower(strings.TrimRight(path, "/")) }

// Literal extracts a string literal from an expression.
func Literal(e ast.Expr) (string, bool) {
	b, ok := e.(*ast.BasicLit)
	if !ok || b.Kind != token.STRING {
		return "", false
	}
	s, err := strconv.Unquote(b.Value)
	return s, err == nil
}
