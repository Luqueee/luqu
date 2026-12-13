// Package gin is the minimal surface of Gin the analyzer recognizes.
package gin

import (
	"net"
	"net/http"
)

type H map[string]any
type HandlerFunc func(*Context)
type Accounts map[string]string
type Param struct{ Key, Value string }
type Params []Param

func (Params) ByName(string) string { return "" }

type Context struct{ Params Params }

func (*Context) Param(string) string                { return "" }
func (*Context) Query(string) string                { return "" }
func (*Context) DefaultQuery(string, string) string { return "" }
func (*Context) GetQuery(string) (string, bool)     { return "", false }
func (*Context) GetHeader(string) string            { return "" }
func (*Context) ShouldBindJSON(any) error           { return nil }
func (*Context) BindJSON(any) error                 { return nil }
func (*Context) Bind(any) error                     { return nil }
func (*Context) JSON(int, any)                      {}
func (*Context) IndentedJSON(int, any)              {}
func (*Context) PureJSON(int, any)                  {}
func (*Context) AbortWithStatusJSON(int, any)       {}
func (*Context) String(int, string, ...any)         {}
func (*Context) MustGet(string) any                 { return nil }
func (*Context) Set(string, any)                    {}

type RouterGroup struct{}

func (*RouterGroup) GET(string, ...HandlerFunc) *RouterGroup    { return nil }
func (*RouterGroup) POST(string, ...HandlerFunc) *RouterGroup   { return nil }
func (*RouterGroup) PUT(string, ...HandlerFunc) *RouterGroup    { return nil }
func (*RouterGroup) PATCH(string, ...HandlerFunc) *RouterGroup  { return nil }
func (*RouterGroup) DELETE(string, ...HandlerFunc) *RouterGroup { return nil }
func (*RouterGroup) Group(string, ...HandlerFunc) *RouterGroup  { return nil }
func (*RouterGroup) Use(...HandlerFunc) *RouterGroup            { return nil }
func (*RouterGroup) Static(string, string) *RouterGroup         { return nil }

type Engine struct{ RouterGroup }

func New() *Engine                             { return nil }
func Default() *Engine                         { return nil }
func (*Engine) Run(...string) error            { return nil }
func (*Engine) RunListener(net.Listener) error { return nil }
func BasicAuth(Accounts) HandlerFunc           { return nil }

func (*Engine) ServeHTTP(http.ResponseWriter, *http.Request) {}

const AuthUserKey = "user"
