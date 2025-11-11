FROM denoland/deno:2.1.4

WORKDIR /app

COPY deno.json .
COPY src ./src
COPY panther ./panther

RUN deno cache src/main.ts

EXPOSE 8000

CMD ["deno", "run", "--allow-net", "--allow-env", "src/main.ts"]
