package routers

import (
	"github.com/gofiber/fiber/v3"

	"tinfra.test/fiber-indirect-fixture/handlers"
)

func Register(app *fiber.App, auth fiber.Handler, store *handlers.Store) {
	app.Get("/health", handlers.NewHealth(store))
	app.Get("/items", auth, handlers.NewSearch(store))
	app.Post("/items", auth, handlers.NewCreate(store))
}
