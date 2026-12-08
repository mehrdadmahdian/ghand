FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api .
# Mount point for the picture library; a new named volume copies this owner.
RUN mkdir -p /out/data/images && chown -R 65532:65532 /out/data

# Minimal, non-root runtime image with CA certs for calling Google.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /api
COPY --from=build --chown=65532:65532 /out/data /data
USER nonroot:nonroot
EXPOSE 8000
ENTRYPOINT ["/api"]
