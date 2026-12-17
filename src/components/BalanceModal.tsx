import React from 'react';
import { Coins, X } from 'lucide-react';
import { formatCurrency } from '../game/towerEngine';

interface BalanceModalProps {
  open: boolean;
  onClose: () => void;
  balance: number;
  onAddFunds: (amount: number) => void;
  onResetBalance: () => void;
}

const TOP_UP_OPTIONS = [100, 500, 1000, 5000];

export const BalanceModal: React.FC<BalanceModalProps> = ({
  open,
  onClose,
  balance,
  onAddFunds,
  onResetBalance,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="balance-modal-title"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#15171D] border border-[#2B2F3D] shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#242834] bg-[#191C24]">
          <div className="flex items-center gap-2">
            <Coins className="w-5 h-5 text-[#F5C438]" aria-hidden="true" />
            <h2 id="balance-modal-title" className="text-base font-bold text-[#F3F4F6]">
              Virtual Bankroll
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bankroll modal"
            className="w-8 h-8 rounded-lg bg-[#222632] text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-[#101217] border border-[#242834] p-3.5 flex items-center justify-between">
            <span className="text-xs text-[#8E95A5]">Current Balance</span>
            <span className="font-mono text-lg font-bold text-[#F5C438] tabular-nums">
              {formatCurrency(balance)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {TOP_UP_OPTIONS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => {
                  onAddFunds(amt);
                  onClose();
                }}
                className="py-2.5 rounded-lg bg-[#1D202A] hover:bg-[#282417] border border-[#2D3140] hover:border-[#F5C438]/60 font-mono text-sm font-bold text-[#F3F4F6] hover:text-[#F5C438] transition-colors cursor-pointer"
              >
                +${amt.toLocaleString()}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onResetBalance();
              onClose();
            }}
            className="w-full py-2.5 rounded-lg bg-[#1B1E27] hover:bg-[#242836] border border-[#2E3342] text-xs font-semibold text-[#C5CAD6] transition-colors cursor-pointer"
          >
            Reset Balance to $2,500.00
          </button>
        </div>
      </div>
    </div>
  );
};
