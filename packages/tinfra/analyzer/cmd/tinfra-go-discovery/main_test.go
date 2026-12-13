package main

import (
	"context"
	"io"
	"strings"
	"testing"
)

func TestArguments(t *testing.T) {
	for _, tc := range []struct {
		args []string
		want string
	}{
		{nil, "usage:"},
		{[]string{"fiber", "/tmp", "id", "/path"}, "usage:"},
		{[]string{"fiber", "relative", "id", "GET", "/path"}, "usage:"},
		{[]string{"fiber", "/tmp", "id", "get", "/path"}, "invalid method"},
		{[]string{"bogus"}, `unknown framework "bogus"`},
	} {
		err := run(context.Background(), tc.args, io.Discard)
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Fatalf("run(%v): %v", tc.args, err)
		}
	}
}
