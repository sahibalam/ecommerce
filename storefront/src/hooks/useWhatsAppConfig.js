import { useContext } from "react";

import {
  WhatsAppConfigContext
} from "../context/WhatsAppConfigContext";

export default function useWhatsAppConfig() {
  return useContext(WhatsAppConfigContext);
}
