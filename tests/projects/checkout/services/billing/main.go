package main

import (
	"fmt"
	"log"
	"net"
	"sync"

	"github.com/gofiber/fiber/v3"
	"github.com/google/uuid"
)

type orderInput struct {
	OrderID string `json:"orderId"`
}
type invoice struct {
	OrderID   string `json:"orderId"`
	InvoiceID string `json:"invoiceId"`
}

var invoicesMu sync.RWMutex
var invoices = map[string]invoice{}

func findInvoice(orderID string) (invoice, bool) {
	invoicesMu.RLock()
	defer invoicesMu.RUnlock()
	record, found := invoices[orderID]
	return record, found
}

func createInvoice(c fiber.Ctx) error {
	var body orderInput
	if err := c.Bind().JSON(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid_json"})
	}
	if body.OrderID == "" {
		return c.Status(fiber.StatusUnprocessableEntity).JSON(fiber.Map{"error": "order_id_required"})
	}
	invoicesMu.Lock()
	record, found := invoices[body.OrderID]
	if !found {
		record = invoice{OrderID: body.OrderID, InvoiceID: uuid.NewString()}
		invoices[body.OrderID] = record
	}
	invoicesMu.Unlock()
	return c.Status(fiber.StatusCreated).JSON(record)
}

func byOrder(c fiber.Ctx) error {
	var body orderInput
	if err := c.Bind().JSON(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid_json"})
	}
	if body.OrderID == "" {
		return c.Status(fiber.StatusUnprocessableEntity).JSON(fiber.Map{"error": "order_id_required"})
	}
	record, found := findInvoice(body.OrderID)
	if !found {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "invoice_not_found"})
	}
	return c.Status(fiber.StatusOK).JSON(fiber.Map{"orderId": record.OrderID, "invoiceId": record.InvoiceID})
}

func main() {
	app := fiber.New()
	app.Get("/health", func(c fiber.Ctx) error { return c.SendStatus(fiber.StatusOK) })
	api := app.Group("/invoices")
	api.Post("/create", createInvoice)
	api.Post("/by-order", byOrder)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("TINFRA_READY http://%s\n", listener.Addr())
	if err := app.Listener(listener, fiber.ListenConfig{DisableStartupMessage: true}); err != nil {
		log.Fatal(err)
	}
}
