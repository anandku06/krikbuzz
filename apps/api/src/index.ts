import app from "./app";
import { prisma } from "./config/database";
import { env } from "./config/env";

const PORT = env.PORT;

async function bootstrap() {
  try {
    await prisma.$connect();
    console.log("Connected to the database");

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to connect to the database:", error);
    process.exit(1);
  }
}

bootstrap();
