import { validateEnv } from "./validateEnv";

export default validateEnv(
  import.meta.env,
  import.meta.env.PROD
);
