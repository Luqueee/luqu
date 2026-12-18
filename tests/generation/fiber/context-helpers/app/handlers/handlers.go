package handlers

import "github.com/gofiber/fiber/v3"

func NewHealth() fiber.Handler {
	return func(c fiber.Ctx) error {
		stamp(c, "health")
		return c.Status(200).JSON(fiber.Map{"status": "ok"})
	}
}

func NewCreate() fiber.Handler {
	type input struct {
		Name string `json:"name"`
	}
	return func(c fiber.Ctx) error {
		var body input
		if _, err := parseBody(c, &body); err != nil {
			return invalid(c)
		}
		stamp(c, "create")
		return c.Status(200).JSON(fiber.Map{"name": body.Name})
	}
}

func NewDynamic() fiber.Handler {
	return func(c fiber.Ctx) error {
		return sendDynamic(c, 200, fiber.Map{"status": "ok"})
	}
}
