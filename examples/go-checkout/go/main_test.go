package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
)

func TestDropReplyAfterSuccessOnce(t *testing.T) {
	var committed atomic.Int32
	billing := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		committed.Add(1)
		w.WriteHeader(http.StatusCreated)
		fmt.Fprint(w, `{"invoiceId":1}`)
	}))
	defer billing.Close()
	target, err := url.Parse(billing.URL)
	if err != nil {
		t.Fatal(err)
	}
	proxy := httptest.NewServer(dropReply(target))
	defer proxy.Close()
	client := proxy.Client()
	for attempt := 1; attempt <= 2; attempt++ {
		response, err := client.Post(proxy.URL+"/invoices", "application/json", strings.NewReader(`{"totalCents":100}`))
		if attempt == 1 {
			if err == nil {
				response.Body.Close()
				t.Fatal("first response was not dropped")
			}
			if committed.Load() != 1 {
				t.Fatal("response dropped before upstream committed")
			}
		} else {
			if err != nil {
				t.Fatal(err)
			}
			response.Body.Close()
			if response.StatusCode != http.StatusCreated {
				t.Fatalf("retry status = %d", response.StatusCode)
			}
		}
	}
}
