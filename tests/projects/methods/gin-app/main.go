package main

import (
	"fmt"
	"log"
	"net"
	"net/http"

	"github.com/gin-gonic/gin"

	"tinfra.test/gin-methods/handlers"
)

type userInput struct {
	Name string `json:"name" binding:"required,min=3,max=20"`
	Role string `json:"role" binding:"required,oneof=admin member"`
	Age  int    `json:"age" binding:"required,min=18"`
}

type user struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

func read(c *gin.Context) {
	id := c.Param("id")
	lang := c.DefaultQuery("lang", "en")
	if id == "missing" {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": id, "lang": lang})
}

func create(c *gin.Context) {
	var body userInput
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if body.Name == "taken" {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "name taken", "field": "name"})
		return
	}
	c.JSON(http.StatusCreated, user{ID: "1", Name: body.Name, Role: body.Role})
}

func change(c *gin.Context) {
	var body userInput
	if err := c.BindJSON(&body); err != nil {
		return
	}
	c.JSON(http.StatusOK, user{ID: c.Param("id"), Name: body.Name, Role: body.Role})
}

func newRouter() *gin.Engine {
	router := gin.New()
	router.GET("/health", func(c *gin.Context) { c.Status(http.StatusOK) })
	router.GET("/users/:id", read)
	router.POST("/users", create)
	router.PUT("/users/:id", change)
	router.DELETE("/users/:id", handlers.Remove)
	admin := router.Group("/admin", gin.BasicAuth(gin.Accounts{"ada": "secret"}))
	admin.GET("/stats", handlers.Admin{}.Stats)
	return router
}

func main() {
	gin.SetMode(gin.ReleaseMode)
	router := newRouter()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("TINFRA_READY http://%s\n", listener.Addr())
	log.Fatal(router.RunListener(listener))
}
