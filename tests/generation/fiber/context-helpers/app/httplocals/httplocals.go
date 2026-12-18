package httplocals

import "github.com/gofiber/fiber/v3"

func Stash(c fiber.Ctx, source string) {
	c.Locals("source", source)
}
