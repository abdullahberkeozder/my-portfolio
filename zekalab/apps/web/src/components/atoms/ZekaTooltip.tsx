import React from "react";
import Tooltip, { type TooltipProps } from "@mui/material/Tooltip";

export const ZekaTooltip: React.FC<TooltipProps> = (props) => (
  <Tooltip arrow placement="top" enterDelay={220} {...props} />
);
