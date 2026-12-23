import "dotenv/config";
import { connectDB } from "../config/db.js";
import { ensureAllIndexes } from "../config/indexes.js";
import { ProductDoc } from "../modules/products/product.model.js";

const SEED_PRODUCTS: Array<Omit<ProductDoc, "_id" | "createdAt" | "updatedAt">> = [
  {
    name: "SaaS Dashboard UI Kit (Figma)",
    slug: "saas-dashboard-ui-kit-figma",
    category: "UI Kits",
    shortDescription: "120+ clean light-mode components, charts, and auto-layout tables.",
    fullDescription:
      "Production-ready Figma UI kit engineered for SaaS founders and product teams. Includes tokens, responsive grids, dark/light states, and clean component variants.",
    thumbnailUrl: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1200&q=80",
    previewImages: [
      "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=1200&q=80",
    ],
    fileStorageKey: "vault/ui-kits/saas-dashboard-ui-kit-v2.fig",
    fileType: "FIG",
    fileSize: "48 MB",
    price: 49,
    discountPrice: 39,
    tags: ["figma", "saas", "dashboard", "ui-kit"],
    sellerId: "seed-seller-1",
    sellerName: "PixelCraft Studio",
    status: "approved",
    totalSales: 84,
    averageRating: 4.9,
    reviewCount: 19,
  },
  {
    name: "Next.js Auth & RBAC Starter",
    slug: "nextjs-auth-rbac-starter",
    category: "Code Templates",
    shortDescription: "TypeScript App Router starter with role guards, Zod schemas, and clean API layer.",
    fullDescription:
      "Kickstart full-stack apps with modular route guards, session verification, pagination helpers, and strict TypeScript configuration.",
    thumbnailUrl: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1200&q=80",
    previewImages: [],
    fileStorageKey: "vault/templates/nextjs-rbac-starter.zip",
    fileType: "ZIP",
    fileSize: "16 MB",
    price: 59,
    discountPrice: null,
    tags: ["nextjs", "typescript", "rbac", "starter"],
    sellerId: "seed-seller-1",
    sellerName: "PixelCraft Studio",
    status: "approved",
    totalSales: 62,
    averageRating: 4.8,
    reviewCount: 14,
  },
  {
    name: "Outline Fintech Icon Pack (1,400+)",
    slug: "outline-fintech-icon-pack",
    category: "Icon Packs",
    shortDescription: "Crisp 1.5px stroke SVG and icon-font pack for banking and wallet apps.",
    fullDescription:
      "1,400+ pixel-aligned vector icons covering cards, transfers, analytics, security, and currency symbols.",
    thumbnailUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1200&q=80",
    previewImages: [],
    fileStorageKey: "vault/icons/fintech-icons-1400.zip",
    fileType: "ZIP",
    fileSize: "22 MB",
    price: 29,
    discountPrice: 19,
    tags: ["icons", "svg", "fintech", "vector"],
    sellerId: "seed-seller-2",
    sellerName: "VectorForge",
    status: "approved",
    totalSales: 112,
    averageRating: 4.7,
    reviewCount: 27,
  },
  {
    name: "Minimalist Editorial Font Family",
    slug: "minimalist-editorial-font-family",
    category: "Fonts",
    shortDescription: "6 weights from Light to Bold with tabular numerals and webfont kits.",
    fullDescription:
      "Designed for digital magazines, portfolios, and documentation sites with generous x-height and crisp kerning.",
    thumbnailUrl: "https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?w=1200&q=80",
    previewImages: [],
    fileStorageKey: "vault/fonts/editorial-sans-family.zip",
    fileType: "ZIP",
    fileSize: "11 MB",
    price: 35,
    discountPrice: null,
    tags: ["font", "typography", "otf", "woff2"],
    sellerId: "seed-seller-2",
    sellerName: "VectorForge",
    status: "approved",
    totalSales: 41,
    averageRating: 4.6,
    reviewCount: 9,
  },
  {
    name: "Abstract Glass 3D Render Pack",
    slug: "abstract-glass-3d-render-pack",
    category: "3D Assets",
    shortDescription: "High-res transparent PNG renders and Blender source scenes.",
    fullDescription:
      "40 studio-lit 3D abstract sculptures in 4K PNG plus editable Blender materials.",
    thumbnailUrl: "https://images.unsplash.com/photo-1633356122544-f134324a6cee?w=1200&q=80",
    previewImages: [],
    fileStorageKey: "vault/3d/glass-renders-4k.zip",
    fileType: "ZIP",
    fileSize: "310 MB",
    price: 44,
    discountPrice: 32,
    tags: ["3d", "blender", "renders", "glass"],
    sellerId: "seed-seller-1",
    sellerName: "PixelCraft Studio",
    status: "pending",
    totalSales: 0,
    averageRating: 0,
    reviewCount: 0,
  },
];

async function runSeed() {
  await ensureAllIndexes();
  const db = await connectDB();
  const productsCol = db.collection<ProductDoc>("products");
  const now = new Date();

  let upserted = 0;
  for (const item of SEED_PRODUCTS) {
    const res = await productsCol.updateOne(
      { slug: item.slug },
      {
        $setOnInsert: {
          ...item,
          createdAt: now,
        },
        $set: {
          updatedAt: now,
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) upserted += 1;
  }

  console.log(`Seed complete. Newly inserted products: ${upserted}/${SEED_PRODUCTS.length}`);
  process.exit(0);
}

runSeed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});