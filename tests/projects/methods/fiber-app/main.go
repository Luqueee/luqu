package main

import (
	"fmt"
	"log"
	"net"

	"github.com/gofiber/fiber/v3"
)

type userInput struct {
	Name string `json:"name"`
}

func read(c fiber.Ctx) error {
	id := c.Params("id")
	lang := c.Query("lang")
	return c.Status(200).JSON(fiber.Map{"id": id, "lang": lang})
}

func change(c fiber.Ctx) error {
	var body userInput
	if err := c.Bind().JSON(&body); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "bad"})
	}
	return c.Status(200).JSON(fiber.Map{"name": body.Name})
}

func remove(c fiber.Ctx) error {
	return c.Status(200).JSON(fiber.Map{"deleted": "yes"})
}

func main() {
	app := fiber.New()
	app.Get("/health", func(c fiber.Ctx) error { return c.SendStatus(fiber.StatusOK) })
	app.Get("/users/:id", read)
	app.Put("/users/:id", change)
	app.Delete("/users/:id", remove)

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("TINFRA_READY http://%s\n", listener.Addr())
	if err := app.Listener(listener, fiber.ListenConfig{DisableStartupMessage: true}); err != nil {
		log.Fatal(err)
	}
}
