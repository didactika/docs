/** An organization associated with Didactika, whose products the portal shows as theirs: an entry of organizations.json. */
export interface Organization {
    /** The login of the organization on GitHub: a product belongs to it when it owns the repository of the product. */
    login: string;
    name: string;
    url: string;
    /** Address of the full logo under `public/`, a PNG. Its mark is the file next to it that ends in `-mark.png`. */
    logo: string;
    summary: Record<string, string>;
    /** The accent of the pages of its products in each color theme, as `#RRGGBB`. */
    accent: {light: string; dark: string};
}

/** An organization as the site reads it. */
export interface OrganisationData extends Organization {
    /** Address of the mark without the wordmark, for small places. */
    mark: string;
}
