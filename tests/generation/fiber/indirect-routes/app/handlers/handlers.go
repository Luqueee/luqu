package handlers

import "github.com/gofiber/fiber/v3"

type Store struct{}

func NewHealth(store *Store) fiber.Handler {
	return func(c fiber.Ctx) error {
		return c.Status(200).JSON(fiber.Map{"status": "ok"})
	}
}

func NewSearch(store *Store) fiber.Handler {
	return func(c fiber.Ctx) error {
		q := c.Query("q")
		if q == "" {
			return c.Status(400).JSON(fiber.Map{"error": "missing q"})
		}
		return c.Status(200).JSON(fiber.Map{"query": q})
	}
}

func NewCreate(store *Store) fiber.Handler {
	type input struct {
		Name string `json:"name"`
	}
	return func(c fiber.Ctx) error {
		var body input
		if err := c.Bind().JSON(&body); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
		}
		return c.Status(200).JSON(fiber.Map{"name": body.Name})
	}
}
