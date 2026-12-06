-- Cost price per product and the cost copied onto each order line, for the profit report.
ALTER TABLE "Product" ADD COLUMN "costPrice" DECIMAL(12,2);
ALTER TABLE "OrderItem" ADD COLUMN "unitCost" DECIMAL(12,2);
