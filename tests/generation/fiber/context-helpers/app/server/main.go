package main

import (
	"github.com/gofiber/fiber/v3"

	"tinfra.test/fiber-helpers-fixture/handlers"
)

func main() {
	app := buildApp()
	_ = app.Listen(":0")
}

func buildApp() *fiber.App {
	app := fiber.New()
	app.Get("/health", handlers.NewHealth())
	app.Post("/items", handlers.NewCreate())
	app.Get("/dynamic", handlers.NewDynamic())
	return app
}
