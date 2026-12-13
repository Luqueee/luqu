package gosource

import "context"

// Analyzer discovers selected operations in a Go module.
type Analyzer func(context.Context, string, []Selection) (Report, error)

// Location identifies a source position.
type Location struct {
	File   string `json:"file"`
	Offset int    `json:"offset"`
}

// Source identifies a hashed source file.
type Source struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
}

// Response describes an operation response.
type Response struct {
	Status int      `json:"status"`
	At     Location `json:"at"`
	Schema any      `json:"schema"`
}

// Body describes an operation request body.
type Body struct {
	At     Location `json:"at"`
	Schema any      `json:"schema"`
}

// Header describes a request header or query parameter.
type Header struct {
	Name     string   `json:"name"`
	At       Location `json:"at"`
	Required bool     `json:"required"`
}

// Param describes a path parameter.
type Param struct {
	Name string   `json:"name"`
	At   Location `json:"at"`
}

// Operation describes a discovered route.
type Operation struct {
	ID        string     `json:"id"`
	Method    string     `json:"method"`
	Path      string     `json:"path"`
	Route     Location   `json:"route"`
	Params    []Param    `json:"params,omitempty"`
	Query     []Header   `json:"query,omitempty"`
	Body      *Body      `json:"body,omitempty"`
	Responses []Response `json:"responses"`
	Headers   []Header   `json:"headers,omitempty"`
}

// Report contains discovered operations and their sources.
type Report struct {
	Version    int         `json:"version"`
	Sources    []Source    `json:"sources"`
	Operations []Operation `json:"operations"`
}

// Selection identifies an operation to discover.
type Selection struct {
	ID     string
	Method string
	Path   string
}
