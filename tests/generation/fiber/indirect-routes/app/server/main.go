package main

import (
	"github.com/gofiber/fiber/v3"

	"tinfra.test/fiber-indirect-fixture/handlers"
	"tinfra.test/fiber-indirect-fixture/middlewares"
	"tinfra.test/fiber-indirect-fixture/routers"
)

func main() {
	app := buildApp(&handlers.Store{})
	_ = app.Listen(":0")
}

func buildApp(store *handlers.Store) *fiber.App {
	app := fiber.New()
	auth := middlewares.Auth("secret")
	if store != nil {
		routers.Register(app, auth, store)
	}
	return app
}
