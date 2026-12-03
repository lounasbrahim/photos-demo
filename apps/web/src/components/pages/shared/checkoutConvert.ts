import type { CheckoutFormValues } from "./CheckoutView";
import type { ShipToValues } from "../PrintUnit/hooks/useSessionStorage";

export function formToShipTo(form: CheckoutFormValues, email: string): ShipToValues {
  const parts = form.fullname.trim().split(/\s+/);
  const firstname = parts[0] ?? "";
  const lastname = parts.slice(1).join(" ") || firstname;
  const wilayaNum = form.wilaya.split("—")[0]?.trim() ?? "";
  const postalCode = wilayaNum.padStart(5, "0");
  return {
    firstname,
    lastname,
    phone: form.phone,
    email,
    addressLine1: form.address,
    addressLine2: form.commune,
    postalCode,
    city: form.wilaya,
    country: "Algeria",
  };
}

export function shipToToForm(shipTo: ShipToValues | null): Partial<CheckoutFormValues> {
  if (!shipTo) return {};
  return {
    fullname: [shipTo.firstname, shipTo.lastname].filter(Boolean).join(" ").trim(),
    phone: shipTo.phone ?? "",
    wilaya: shipTo.city ?? "",
    commune: shipTo.addressLine2 ?? "",
    address: shipTo.addressLine1 ?? "",
  };
}
