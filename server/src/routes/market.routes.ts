import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { pool } from "../config/database.js";
import { authenticateToken, requireRole } from "../middleware/auth.js";

const router = Router();
const uuid = z.string().uuid();

// GET /api/parts?q=brake
router.get("/parts", async (req: Request, res: Response): Promise<void> => {
  const parsed = z.object({
    q: z.string().trim().max(150).optional(),
    make: z.string().trim().max(100).optional(),
    model: z.string().trim().max(100).optional(),
    year: z.coerce.number().int().min(1950).max(2100).optional()
  }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid search filters.", errors: parsed.error.flatten().fieldErrors });
    return;
  }
  try {
    const { q, make, model, year } = parsed.data;
    const values: unknown[] = [];
    const where: string[] = [];
    if (q) {
      values.push(`%${q}%`);
      where.push(`(part_name ILIKE $${values.length} OR COALESCE(description,'') ILIKE $${values.length} OR COALESCE(car_make,'') ILIKE $${values.length} OR COALESCE(car_model,'') ILIKE $${values.length})`);
    }
    if (make) { values.push(make); where.push(`car_make ILIKE $${values.length}`); }
    if (model) { values.push(model); where.push(`car_model ILIKE $${values.length}`); }
    if (year) { values.push(year); where.push(`car_year = $${values.length}`); }
    const result = await pool.query(
      `SELECT id, part_name, description, car_make, car_model, car_year, created_at
       FROM car_part ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY part_name LIMIT 100`,
      values
    );
    res.json({ parts: result.rows });
  } catch (error) {
    console.error("Parts search error:", error);
    res.status(500).json({ message: "Could not search car parts." });
  }
});

// GET /api/parts/:id/offers
router.get("/parts/:id/offers", async (req: Request, res: Response): Promise<void> => {
  if (!uuid.safeParse(req.params.id).success) { res.status(400).json({ message: "Invalid car part ID." }); return; }
  try {
    const part = await pool.query(
      "SELECT id, part_name, description, car_make, car_model, car_year FROM car_part WHERE id = $1",
      [req.params.id]
    );
    if (!part.rows[0]) { res.status(404).json({ message: "Car part not found." }); return; }
    const offers = await pool.query(
      `SELECT si.id AS inventory_id, si.price, si.quantity, s.id AS shop_id,
              s.shop_name, s.address, s.phone
       FROM shop_inventory si JOIN shop s ON s.id = si.shop_id
       WHERE si.car_part_id = $1 ORDER BY si.price ASC`,
      [req.params.id]
    );
    res.json({ part: part.rows[0], offers: offers.rows });
  } catch (error) {
    console.error("Part offers error:", error);
    res.status(500).json({ message: "Could not retrieve shop offers." });
  }
});

// GET /api/parts/:id
router.get("/parts/:id", async (req: Request, res: Response): Promise<void> => {
  if (!uuid.safeParse(req.params.id).success) { res.status(400).json({ message: "Invalid car part ID." }); return; }
  try {
    const result = await pool.query(
      "SELECT id, part_name, description, car_make, car_model, car_year FROM car_part WHERE id = $1",
      [req.params.id]
    );
    if (!result.rows[0]) { res.status(404).json({ message: "Car part not found." }); return; }
    res.json({ part: result.rows[0] });
  } catch (error) {
    console.error("Part details error:", error);
    res.status(500).json({ message: "Could not retrieve car part." });
  }
});

// GET /api/shops/nearby?lat=..&lng=..&radiusKm=25
router.get("/shops/nearby", async (req: Request, res: Response): Promise<void> => {
  const parsed = z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radiusKm: z.coerce.number().min(1).max(100).default(25)
  }).safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ message: "Provide valid latitude, longitude, and radius." }); return; }
  const { lat, lng, radiusKm } = parsed.data;
  try {
    const result = await pool.query(
      `SELECT s.id, s.shop_name, s.address, s.phone, s.latitude, s.longitude,
       (6371 * acos(LEAST(1,GREATEST(-1,
         cos(radians($1))*cos(radians(s.latitude))*cos(radians(s.longitude)-radians($2))+
         sin(radians($1))*sin(radians(s.latitude))
       )))) AS distance_km
       FROM shop s
       WHERE (6371 * acos(LEAST(1,GREATEST(-1,
         cos(radians($1))*cos(radians(s.latitude))*cos(radians(s.longitude)-radians($2))+
         sin(radians($1))*sin(radians(s.latitude))
       )))) <= $3
       ORDER BY distance_km LIMIT 100`,
      [lat, lng, radiusKm]
    );
    res.json({ shops: result.rows });
  } catch (error) {
    console.error("Nearby shops error:", error);
    res.status(500).json({ message: "Could not find nearby shops." });
  }
});

// GET /api/shops/:id
router.get("/shops/:id", async (req: Request, res: Response): Promise<void> => {
  if (!uuid.safeParse(req.params.id).success) { res.status(400).json({ message: "Invalid shop ID." }); return; }
  try {
    const result = await pool.query(
      "SELECT id, shop_name, address, phone, latitude, longitude FROM shop WHERE id = $1",
      [req.params.id]
    );
    if (!result.rows[0]) { res.status(404).json({ message: "Shop not found." }); return; }
    res.json({ shop: result.rows[0] });
  } catch (error) {
    console.error("Shop details error:", error);
    res.status(500).json({ message: "Could not retrieve shop details." });
  }
});

// GET /api/inventory/shop/:shopId
router.get("/inventory/shop/:shopId", async (req: Request, res: Response): Promise<void> => {
  if (!uuid.safeParse(req.params.shopId).success) { res.status(400).json({ message: "Invalid shop ID." }); return; }
  try {
    const result = await pool.query(
      `SELECT si.id, si.price, si.quantity, cp.id AS car_part_id,
              cp.part_name, cp.car_make, cp.car_model, cp.car_year
       FROM shop_inventory si JOIN car_part cp ON cp.id = si.car_part_id
       WHERE si.shop_id = $1 ORDER BY cp.part_name`,
      [req.params.shopId]
    );
    res.json({ inventory: result.rows });
  } catch (error) {
    console.error("Shop inventory error:", error);
    res.status(500).json({ message: "Could not retrieve shop inventory." });
  }
});

// GET /api/seller/dashboard
router.get("/seller/dashboard", authenticateToken, requireRole("seller"), async (req: Request, res: Response): Promise<void> => {
  try {
    const shopResult = await pool.query(
      `SELECT sh.id, sh.shop_name, sh.address, sh.phone
       FROM shop sh JOIN seller se ON se.id = sh.seller_id
       WHERE se.user_id = $1 ORDER BY sh.created_at LIMIT 1`,
      [req.authUser!.id]
    );
    const shop = shopResult.rows[0];
    if (!shop) { res.status(404).json({ message: "No shop is linked to this seller account yet." }); return; }
    const inventory = await pool.query(
      `SELECT si.id, si.price, si.quantity, cp.id AS car_part_id, cp.part_name,
              cp.car_make, cp.car_model, cp.car_year
       FROM shop_inventory si JOIN car_part cp ON cp.id = si.car_part_id
       WHERE si.shop_id = $1 ORDER BY cp.part_name`,
      [shop.id]
    );
    res.json({ shop, inventory: inventory.rows });
  } catch (error) {
    console.error("Seller dashboard error:", error);
    res.status(500).json({ message: "Could not load seller dashboard." });
  }
});

// POST /api/inventory — seller can only edit their own shop's inventory
router.post("/inventory", authenticateToken, requireRole("seller"), async (req: Request, res: Response): Promise<void> => {
  const parsed = z.object({
    carPartId: uuid,
    price: z.number().finite().min(0).max(99999999),
    quantity: z.number().int().min(0).max(1000000)
  }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "Invalid inventory details.", errors: parsed.error.flatten().fieldErrors }); return; }
  try {
    const shop = await pool.query(
      "SELECT sh.id FROM shop sh JOIN seller se ON se.id = sh.seller_id WHERE se.user_id = $1 LIMIT 1",
      [req.authUser!.id]
    );
    if (!shop.rows[0]) { res.status(404).json({ message: "No shop is linked to this seller account." }); return; }
    const result = await pool.query(
      `INSERT INTO shop_inventory (shop_id, car_part_id, price, quantity)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (shop_id,car_part_id)
       DO UPDATE SET price=EXCLUDED.price, quantity=EXCLUDED.quantity
       RETURNING id, shop_id, car_part_id, price, quantity`,
      [shop.rows[0].id, parsed.data.carPartId, parsed.data.price, parsed.data.quantity]
    );
    res.json({ message: "Inventory saved.", inventory: result.rows[0] });
  } catch (error: unknown) {
    if ((error as {code?:string}).code === "23503") { res.status(404).json({ message: "Car part not found." }); return; }
    console.error("Inventory update error:", error);
    res.status(500).json({ message: "Could not save inventory." });
  }
});

// GET/PATCH /api/users/me/profile
router.get("/users/me/profile", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const userResult = await pool.query(
      "SELECT id,email,role,created_at FROM users WHERE id=$1",
      [req.authUser!.id]
    );
    const user = userResult.rows[0];
    if (!user) { res.status(404).json({ message: "Account not found." }); return; }
    let profile = null;
    if (user.role === "customer" || user.role === "seller") {
      const result = await pool.query(
        `SELECT id,full_name,email,phone FROM ${user.role} WHERE user_id=$1`,
        [user.id]
      );
      profile = result.rows[0] ?? null;
    }
    res.json({ user, profile });
  } catch (error) {
    console.error("Profile lookup error:", error);
    res.status(500).json({ message: "Could not retrieve profile." });
  }
});

router.patch("/users/me/profile", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  const parsed = z.object({
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(20).optional()
  }).strict().refine(v => Object.keys(v).length > 0).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "Invalid profile details." }); return; }
  const role = req.authUser!.role;
  if (role !== "customer" && role !== "seller") { res.status(400).json({ message: "This account has no editable profile." }); return; }
  try {
    const sets: string[] = []; const values: unknown[] = [];
    if (parsed.data.fullName !== undefined) { values.push(parsed.data.fullName); sets.push(`full_name=$${values.length}`); }
    if (parsed.data.phone !== undefined) { values.push(parsed.data.phone); sets.push(`phone=$${values.length}`); }
    values.push(req.authUser!.id);
    const result = await pool.query(
      `UPDATE ${role} SET ${sets.join(",")} WHERE user_id=$${values.length}
       RETURNING id,full_name,email,phone`,
      values
    );
    if (!result.rows[0]) { res.status(404).json({ message: "Profile not found." }); return; }
    res.json({ profile: result.rows[0] });
  } catch (error) {
    console.error("Profile update error:", error);
    res.status(500).json({ message: "Could not update profile." });
  }
});

export default router;
