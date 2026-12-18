import { useQuery } from "@tanstack/react-query";
import { listParameters, ParameterCategory } from "../api/parameters";

export function useParametersList(category: ParameterCategory) {
  return useQuery({
    queryKey: ["parameters", category],
    queryFn: () => listParameters(category),
  });
}
