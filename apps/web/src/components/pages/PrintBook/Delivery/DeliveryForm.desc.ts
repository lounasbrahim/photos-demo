type FieldDesc = {
  name: string;
  labelKey: string;
  placeholderKey: string;
  required?: boolean;
  type?: string;
  autoComplete?: string;
  maxLength?: number;
};

export const FIELDS: FieldDesc[] = [
  { name: "firstname",    labelKey: "print:field.first_name",    placeholderKey: "print:field.first_name_placeholder",    required: true,  autoComplete: "given-name",    maxLength: 35  },
  { name: "lastname",     labelKey: "print:field.last_name",     placeholderKey: "print:field.last_name_placeholder",     required: true,  autoComplete: "family-name",   maxLength: 35  },
  { name: "phone",        labelKey: "print:field.phone",         placeholderKey: "print:field.phone_placeholder",         required: true,  type: "tel",  autoComplete: "tel",           maxLength: 16  },
  { name: "email",        labelKey: "print:field.email",         placeholderKey: "print:field.email_placeholder",         required: true,  type: "email", autoComplete: "email",        maxLength: 256 },
  { name: "addressLine1", labelKey: "print:field.address_line_1", placeholderKey: "print:field.address_line_1_placeholder", required: true, autoComplete: "address-line1", maxLength: 35 },
  { name: "addressLine2", labelKey: "print:field.address_line_2", placeholderKey: "print:field.address_line_2_placeholder",                autoComplete: "address-line2", maxLength: 35 },
  { name: "postalCode",   labelKey: "print:field.postal_code",   placeholderKey: "print:field.postal_code_placeholder",   required: true,  autoComplete: "postal-code",   maxLength: 10  },
  { name: "city",         labelKey: "print:field.city",          placeholderKey: "print:field.city_placeholder",          required: true,  autoComplete: "address-level2", maxLength: 35 },
  { name: "country",      labelKey: "print:field.country",       placeholderKey: "print:field.country_placeholder",       required: true,  autoComplete: "country",       maxLength: 60  },
];
