package handlers

import (
	"bytes"
	"encoding/json"

	"github.com/gofiber/fiber/v3"

	"tinfra.test/fiber-helpers-fixture/httplocals"
)

// stamp only writes headers and locals, so it does not change the contract.
func stamp(c fiber.Ctx, source string) {
	httplocals.Stash(c, source)
	c.Set("X-Source", source)
}

// parseBody decodes the raw body into dst; the request schema is the type of dst at the call site.
func parseBody(c fiber.Ctx, dst any) (bool, error) {
	raw := bytes.TrimSpace(c.Body())
	if len(raw) == 0 {
		return false, nil
	}
	return true, json.Unmarshal(raw, dst)
}

func invalid(c fiber.Ctx) error {
	stamp(c, "invalid")
	return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
}

// sendDynamic cannot be modelled: its status is only known at runtime.
func sendDynamic[T any](c fiber.Ctx, status int, v T) error {
	return c.Status(status).JSON(v)
}
