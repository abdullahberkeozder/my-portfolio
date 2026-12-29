import React from "react";
import TextField, { type TextFieldProps } from "@mui/material/TextField";

export const ZekaTextField: React.FC<TextFieldProps> = ({ sx, ...rest }) => (
  <TextField
    size="small"
    variant="outlined"
    sx={[
      {
        "& .MuiInputBase-input": {
          fontSize: "0.75rem",
          py: "7px",
        },
        "& .MuiInputBase-inputMultiline": {
          py: 0,
        },
      },
      ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
    ]}
    {...rest}
  />
);
