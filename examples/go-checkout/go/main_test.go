package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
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

func TestBillingPostgres(t *testing.T) {
	databaseURL := os.Getenv("TINFRA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TINFRA_TEST_DATABASE_URL is not set")
	}
	target, err := url.Parse(databaseURL)
	if err != nil || target.Scheme != "postgres" || target.Hostname() != "127.0.0.1" || target.RawQuery != "" {
		t.Fatal("TINFRA_TEST_DATABASE_URL must be a postgres URL on 127.0.0.1 without query parameters")
	}
	port, err := strconv.Atoi(target.Port())
	if err != nil || port < 1 || port > 65535 {
		t.Fatal("TINFRA_TEST_DATABASE_URL must have a valid port")
	}
	total, err := strconv.Atoi(os.Getenv("TINFRA_TEST_TOTAL_CENTS"))
	if err != nil || total <= 0 || total > 2147483647 {
		t.Fatal("TINFRA_TEST_TOTAL_CENTS must be a positive 32-bit integer")
	}
	db, err := sql.Open("postgres", databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	if err := initializeDatabase(ctx, db); err != nil {
		t.Fatal(err)
	}
	const key = "tinfra-billing-test"
	for range 2 {
		req := httptest.NewRequest(http.MethodPost, "/invoices", strings.NewReader(fmt.Sprintf(`{"totalCents":%d}`, total))).WithContext(ctx)
		req.Header.Set("Idempotency-Key", key)
		recorder := httptest.NewRecorder()
		billing(db).ServeHTTP(recorder, req)
		if recorder.Code != http.StatusCreated {
			t.Fatalf("billing status = %d, body = %s", recorder.Code, recorder.Body.String())
		}
	}
	var count, persistedTotal int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*), COALESCE(MAX(total_cents), 0) FROM invoices WHERE idempotency_key = $1`, key).Scan(&count, &persistedTotal); err != nil {
		t.Fatal(err)
	}
	if count != 1 || persistedTotal != total {
		t.Fatalf("invoices for key: count = %d, total = %d; want 1, %d", count, persistedTotal, total)
	}
}
