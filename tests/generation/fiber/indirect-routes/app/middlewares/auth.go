package middlewares

import "github.com/gofiber/fiber/v3"

// Auth is a plain fiber.Handler factory: it reads Authorization and continues with c.Next().
func Auth(secret string) fiber.Handler {
	return func(c fiber.Ctx) error {
		if c.Get(fiber.HeaderAuthorization) != "Bearer "+secret {
			return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
		}
		return c.Next()
	}
}
