package main

import (
	"fmt"
	"net"
	"os"

	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	pb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protodesc"
	"google.golang.org/protobuf/types/descriptorpb"
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "descriptor" {
		file := protodesc.ToFileDescriptorProto(pb.File_grpc_health_v1_health_proto)
		// Language-specific generation options do not affect the gRPC wire contract.
		file.Options = nil
		data, err := proto.Marshal(&descriptorpb.FileDescriptorSet{File: []*descriptorpb.FileDescriptorProto{file}})
		if err != nil {
			panic(err)
		}
		if err := os.WriteFile("health.pb", data, 0600); err != nil {
			panic(err)
		}
		return
	}
	address := "127.0.0.1:0"
	if len(os.Args) > 1 {
		address = net.JoinHostPort("127.0.0.1", os.Args[1])
		fmt.Printf("PID %d\n", os.Getpid())
	}
	listener, err := net.Listen("tcp", address)
	if err != nil {
		panic(err)
	}
	server := grpc.NewServer()
	pb.RegisterHealthServer(server, health.NewServer())
	fmt.Println(listener.Addr().String())
	if err := server.Serve(listener); err != nil {
		panic(err)
	}
}
