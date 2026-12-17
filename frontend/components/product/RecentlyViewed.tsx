"use client";

import ProductCard from "@/components/home/ProductCard";
import { readStoredValue, removeStoredValue, STORAGE_KEYS } from "@/lib/storageKeys";
import type { Product } from "@/types/product";
import { useEffect, useState } from "react";

const MAX_STORED = 8;
const MAX_SHOWN = 4;

function readViewedIds(): number[] {
  try {
    const value: unknown = JSON.parse(readStoredValue(STORAGE_KEYS.recentlyViewed) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is number => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

// Only product IDs are stored, so names, prices, and stock are always current.
export default function RecentlyViewed({ productId }: { productId: number }) {
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    let isMounted = true;
    const previousIds = readViewedIds().filter((id) => id !== productId);

    try {
      localStorage.setItem(
        STORAGE_KEYS.recentlyViewed,
        JSON.stringify([productId, ...previousIds].slice(0, MAX_STORED))
      );
    } catch {
      // Storage can be full or blocked; the page works without history.
    }

    Promise.all(
      previousIds.slice(0, MAX_SHOWN).map((id) =>
        fetch(`/api/products/${id}`)
          .then((response) => (response.ok ? (response.json() as Promise<Product>) : null))
          .catch(() => null)
      )
    ).then((results) => {
      if (isMounted) setProducts(results.filter((item): item is Product => item !== null));
    });

    return () => {
      isMounted = false;
    };
  }, [productId]);

  const clearHistory = () => {
    removeStoredValue(STORAGE_KEYS.recentlyViewed);
    setProducts([]);
  };

  if (products.length === 0) {
    return null;
  }

  return (
    <section className="pt-16">
      <div className="mb-12 flex flex-col gap-6 border-b border-[#28171a]/12 pb-7 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="font-serif text-4xl font-normal tracking-[-0.04em] text-[#28171a] sm:text-5xl">
          Sản phẩm đã xem gần đây
        </h2>
        <button
          type="button"
          onClick={clearHistory}
          className="self-start text-[10px] font-bold uppercase tracking-[0.22em] text-[#28171a] transition hover:text-[#7a2130] sm:self-auto"
        >
          Xóa lịch sử xem
        </button>
      </div>

      <div className="grid grid-cols-1 gap-x-5 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}
