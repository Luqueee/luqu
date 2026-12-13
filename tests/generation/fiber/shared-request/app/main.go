package main

import (
	"fmt"
	"log"
	"net"
	"os"
	"strconv"

	"github.com/gofiber/fiber/v3"
)

func main() {
	app := fiber.New()
	app.Get("/health", func(c fiber.Ctx) error { return c.SendStatus(fiber.StatusOK) })
	api := app.Group("/api")
	api.Post("/strict", strict)
	api.Post("/relaxed", relaxed)

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	if path := os.Getenv("TINFRA_FIXTURE_PID"); path != "" {
		if err := os.WriteFile(path, []byte(strconv.Itoa(os.Getpid())), 0600); err != nil {
			log.Fatal(err)
		}
	}
	fmt.Printf("TINFRA_READY http://%s\n", listener.Addr())
	if err := app.Listener(listener, fiber.ListenConfig{DisableStartupMessage: true}); err != nil {
		log.Fatal(err)
	}
}
