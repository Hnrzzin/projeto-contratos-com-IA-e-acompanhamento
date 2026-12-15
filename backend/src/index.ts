import { criarApp } from "./app.js";

const porta = Number(process.env.PORTA ?? "3000");
const app = criarApp(undefined, true);

try {
  await app.listen({ port: porta, host: "127.0.0.1" });
} catch (erro) {
  app.log.error(erro);
  process.exit(1);
}
