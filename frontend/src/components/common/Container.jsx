import { cn } from "../../utils/cn";

/**
 * Consistent max-width + horizontal padding wrapper used by every section.
 */
function Container({ children, className = "", as: Tag = "div" }) {
  return <Tag className={cn("container-app", className)}>{children}</Tag>;
}

export default Container;
