import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // ─── Users ─────────────────────────────────────────────────────────────────

  const passwordHash = await bcrypt.hash('Password123!', 12);

  const customer = await prisma.user.upsert({
    where: { email: 'customer@test.com' },
    update: {},
    create: {
      email: 'customer@test.com',
      phone: '+972501234567',
      phoneVerified: true,
      emailVerified: true,
      passwordHash,
      firstName: 'ישראל',
      lastName: 'ישראלי',
      role: 'CUSTOMER',
    },
  });

  const owner = await prisma.user.upsert({
    where: { email: 'owner@test.com' },
    update: {},
    create: {
      email: 'owner@test.com',
      phone: '+972521234567',
      phoneVerified: true,
      emailVerified: true,
      passwordHash,
      firstName: 'שרה',
      lastName: 'כהן',
      role: 'BUSINESS_OWNER',
    },
  });

  const courierUser = await prisma.user.upsert({
    where: { email: 'courier@test.com' },
    update: {},
    create: {
      email: 'courier@test.com',
      phone: '+972531234567',
      phoneVerified: true,
      emailVerified: true,
      passwordHash,
      firstName: 'דוד',
      lastName: 'לוי',
      role: 'COURIER',
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@citygo.co.il' },
    update: {},
    create: {
      email: 'admin@citygo.co.il',
      phone: '+972541234567',
      phoneVerified: true,
      emailVerified: true,
      passwordHash,
      firstName: 'Admin',
      lastName: 'CityGO',
      role: 'ADMIN',
    },
  });

  // ─── Addresses ─────────────────────────────────────────────────────────────

  await prisma.address.upsert({
    where: { id: 'addr-customer-1' },
    update: {},
    create: {
      id: 'addr-customer-1',
      userId: customer.id,
      label: 'בית',
      street: 'דיזנגוף 50',
      city: 'תל אביב',
      lat: 32.0765,
      lng: 34.7745,
      isDefault: true,
    },
  });

  // ─── Restaurant ────────────────────────────────────────────────────────────

  const restaurant = await prisma.restaurant.upsert({
    where: { slug: 'pizza-roma' },
    update: {},
    create: {
      ownerId: owner.id,
      name: 'פיצה רומא',
      slug: 'pizza-roma',
      description: 'הפיצה האיטלקית הכי טובה בתל אביב',
      cuisineTypes: ['pizza', 'italian'],
      lat: 32.0853,
      lng: 34.7818,
      addressStreet: 'בן יהודה 120',
      addressCity: 'תל אביב',
      status: 'ACTIVE',
      isAcceptingOrders: true,
      prepTimeMin: 20,
      deliveryFee: 8,
      freeDeliveryAbove: 80,
      minOrderAmount: 30,
      rating: 4.7,
      ratingCount: 142,
    },
  });

  // Operating hours
  for (let day = 0; day <= 6; day++) {
    await prisma.operatingHours.upsert({
      where: { id: `oh-${restaurant.id}-${day}` },
      update: {},
      create: {
        id: `oh-${restaurant.id}-${day}`,
        restaurantId: restaurant.id,
        dayOfWeek: day,
        openTime: '11:00',
        closeTime: '23:00',
        isClosed: day === 6,
      },
    });
  }

  // Menu
  const cat1 = await prisma.menuCategory.upsert({
    where: { id: 'cat-pizza' },
    update: {},
    create: { id: 'cat-pizza', restaurantId: restaurant.id, name: 'פיצות', sortOrder: 0 },
  });
  const cat2 = await prisma.menuCategory.upsert({
    where: { id: 'cat-drinks' },
    update: {},
    create: { id: 'cat-drinks', restaurantId: restaurant.id, name: 'שתייה', sortOrder: 1 },
  });

  const margherita = await prisma.menuItem.upsert({
    where: { id: 'item-margherita' },
    update: {},
    create: {
      id: 'item-margherita',
      categoryId: cat1.id,
      restaurantId: restaurant.id,
      name: 'מרגריטה',
      description: 'רוטב עגבניות, מוצרלה, בזיליקום טרי',
      basePrice: 52,
      dietaryTags: ['vegetarian'],
      allergens: ['gluten', 'dairy'],
      sortOrder: 0,
    },
  });

  await prisma.modifierGroup.upsert({
    where: { id: 'mg-size' },
    update: {},
    create: {
      id: 'mg-size',
      menuItemId: margherita.id,
      name: 'גודל',
      type: 'SINGLE_SELECT',
      isRequired: true,
      options: {
        create: [
          { name: 'אישי (26 ס"מ)', priceDelta: 0, sortOrder: 0 },
          { name: 'משפחתי (32 ס"מ)', priceDelta: 15, sortOrder: 1 },
        ],
      },
    },
  });

  await prisma.menuItem.upsert({
    where: { id: 'item-cola' },
    update: {},
    create: {
      id: 'item-cola',
      categoryId: cat2.id,
      restaurantId: restaurant.id,
      name: 'קולה 500 מ"ל',
      basePrice: 12,
      sortOrder: 0,
    },
  });

  // ─── Courier ───────────────────────────────────────────────────────────────

  await prisma.courier.upsert({
    where: { userId: courierUser.id },
    update: {},
    create: {
      userId: courierUser.id,
      vehicleType: 'SCOOTER',
      vehiclePlate: '12-345-67',
      status: 'OFFLINE',
      isApproved: true,
      rating: 4.8,
      ratingCount: 89,
      totalDeliveries: 432,
    },
  });

  // ─── Promo ─────────────────────────────────────────────────────────────────

  await prisma.promoCode.upsert({
    where: { code: 'WELCOME20' },
    update: {},
    create: {
      code: 'WELCOME20',
      description: '20% הנחה להזמנה הראשונה',
      type: 'PERCENTAGE_DISCOUNT',
      discountValue: 20,
      maxDiscountAmount: 30,
      minOrderAmount: 50,
      applicableTo: 'NEW_USERS',
      maxUsesPerUser: 1,
      validFrom: new Date('2024-01-01'),
      validUntil: new Date('2030-12-31'),
      createdById: admin.id,
    },
  });

  console.log('✅ Seed complete!');
  console.log('\nTest accounts:');
  console.log('  Customer: customer@test.com / Password123!');
  console.log('  Owner:    owner@test.com / Password123!');
  console.log('  Courier:  courier@test.com / Password123!');
  console.log('  Admin:    admin@citygo.co.il / Password123!');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
